BEGIN;

-- =====================================================
-- 1. PRESERVE GENERATED BILLS WHEN A STUDENT IS DELETED
-- =====================================================

ALTER TABLE public.bills
  ADD COLUMN IF NOT EXISTS student_name text,
  ADD COLUMN IF NOT EXISTS student_is_alumni boolean,
  ADD COLUMN IF NOT EXISTS student_room_no text;

-- Backfill snapshot fields on existing bills from active students.
UPDATE public.bills b
SET
  student_name = COALESCE(NULLIF(btrim(b.student_name), ''), s.full_name),
  student_is_alumni = COALESCE(b.student_is_alumni, s.is_alumni, false),
  student_room_no = COALESCE(b.student_room_no, s.room_no)
FROM public.students s
WHERE b.student_id = s.id
  AND (
    b.student_name IS NULL
    OR btrim(b.student_name) = ''
    OR b.student_is_alumni IS NULL
    OR (b.student_room_no IS NULL AND s.room_no IS NOT NULL)
  );

-- Allow student_id to become NULL instead of cascading bill deletion.
ALTER TABLE public.bills
  ALTER COLUMN student_id DROP NOT NULL;

DO $$
DECLARE
  v_constraint_name text;
BEGIN
  FOR v_constraint_name IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    JOIN pg_attribute att ON att.attrelid = rel.oid AND att.attnum = ANY(con.conkey)
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'bills'
      AND con.contype = 'f'
      AND att.attname = 'student_id'
  LOOP
    EXECUTE format('ALTER TABLE public.bills DROP CONSTRAINT %I', v_constraint_name);
  END LOOP;
END $$;

ALTER TABLE public.bills
  ADD CONSTRAINT bills_student_id_fkey
  FOREIGN KEY (student_id)
  REFERENCES public.students(id)
  ON DELETE SET NULL;

-- Snapshot student info onto any generated bills right before student deletion.
CREATE OR REPLACE FUNCTION public.preserve_bills_on_student_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.bills
  SET
    student_name = COALESCE(NULLIF(btrim(OLD.full_name), ''), student_name),
    student_is_alumni = COALESCE(OLD.is_alumni, student_is_alumni, false),
    student_room_no = COALESCE(OLD.room_no, student_room_no)
  WHERE student_id = OLD.id;

  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS preserve_bills_on_student_delete ON public.students;

CREATE TRIGGER preserve_bills_on_student_delete
  BEFORE DELETE ON public.students
  FOR EACH ROW
  EXECUTE FUNCTION public.preserve_bills_on_student_delete();

-- =====================================================
-- 2. CALENDAR-MONTH BILL GENERATION WITH PRESERVED COUNTS
-- =====================================================

CREATE OR REPLACE FUNCTION public.generate_monthly_bills(
  p_hostel_id uuid,
  p_month date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_mess_total numeric;
  v_common_total numeric;
  v_allowance_total numeric;
  v_room_rent_total numeric;

  v_total_expense numeric;
  v_active_present_days int := 0;
  v_deleted_present_days int := 0;
  v_total_present_days int := 0;

  v_mess_per_day numeric;
  v_common_per_student numeric;
  v_allowance_per_student numeric;
  v_room_rent_per_student numeric;

  v_active_student_count int := 0;
  v_active_permanent_count int := 0;
  v_deleted_billed_count int := 0;
  v_deleted_permanent_count int := 0;
  v_student_count int := 0;
  v_permanent_count int := 0;

  v_days_in_month int;
  v_mess_leave_days int := 0;

  v_month_start date;
  v_month_end date;
  v_billing_start date;

  v_bills_inserted int := 0;
  v_deleted_updated int := 0;

  v_student_rec record;
  v_student_present_days int;
  v_mess_portion numeric;
  v_bill_amount numeric;
  v_is_alumni boolean;
  v_attendance jsonb;
BEGIN
  -- Verify caller is a warden of this hostel.
  IF NOT EXISTS (
    SELECT 1
    FROM public.wardens
    WHERE wardens.id = auth.uid()
      AND wardens.hostel_id = p_hostel_id
  ) THEN
    RETURN jsonb_build_object(
      'error',
      'Not authorized: only the warden can generate bills'
    );
  END IF;

  -- Match frontend calendar-month billing window.
  v_month_start := date_trunc('month', p_month)::date;
  v_month_end := (
    date_trunc('month', p_month)
    + interval '1 month'
    - interval '1 day'
  )::date;
  v_billing_start := v_month_start;
  v_days_in_month := EXTRACT(day FROM v_month_end)::int;

  -- Sum expense items for the target month.
  SELECT
    COALESCE(SUM(CASE WHEN type = 'mess_bill' THEN amount ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN type = 'common_bill' THEN amount ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN type = 'allowance' THEN amount ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN type = 'room_rent' THEN amount ELSE 0 END), 0)
  INTO
    v_mess_total,
    v_common_total,
    v_allowance_total,
    v_room_rent_total
  FROM public.expense_items
  WHERE hostel_id = p_hostel_id
    AND date_trunc('month', month)::date = v_month_start;

  v_total_expense :=
    COALESCE(v_mess_total, 0)
    + COALESCE(v_common_total, 0)
    + COALESCE(v_allowance_total, 0)
    + COALESCE(v_room_rent_total, 0);

  IF v_total_expense <= 0 THEN
    RETURN jsonb_build_object(
      'error',
      'No expense items found for this month. Please add expense items first.'
    );
  END IF;

  -- Count preserved bills from students deleted after bills were generated.
  SELECT
    COUNT(*)::int,
    COUNT(*) FILTER (WHERE student_is_alumni IS NOT TRUE)::int,
    COALESCE(SUM(GREATEST(present_days, 0)), 0)::int
  INTO
    v_deleted_billed_count,
    v_deleted_permanent_count,
    v_deleted_present_days
  FROM public.bills
  WHERE hostel_id = p_hostel_id
    AND month = v_month_start
    AND student_id IS NULL;

  -- Count active students.
  SELECT COUNT(*)::int
  INTO v_active_student_count
  FROM public.students
  WHERE hostel_id = p_hostel_id;

  SELECT COUNT(*)::int
  INTO v_active_permanent_count
  FROM public.students
  WHERE hostel_id = p_hostel_id
    AND is_alumni IS NOT TRUE;

  v_student_count := v_active_student_count + v_deleted_billed_count;
  v_permanent_count := v_active_permanent_count + v_deleted_permanent_count;

  IF v_student_count = 0 THEN
    RETURN jsonb_build_object(
      'error',
      'No students in this hostel.'
    );
  END IF;

  -- Count distinct mess leave days within the calendar month.
  SELECT COUNT(DISTINCT d.dt::date)::int
  INTO v_mess_leave_days
  FROM generate_series(
    v_billing_start,
    v_month_end,
    interval '1 day'
  ) AS d(dt)
  JOIN public.mess_leaves ml
    ON ml.hostel_id = p_hostel_id
   AND d.dt::date BETWEEN ml.start_date AND ml.end_date;

  -- Compute active student attendance.
  SELECT
    COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb),
    COALESCE(SUM(t.present_days), 0)::int
  INTO
    v_attendance,
    v_active_present_days
  FROM (
    SELECT
      s.id AS student_id,
      s.full_name AS student_name,
      s.room_no AS student_room_no,
      COALESCE(s.is_alumni, false) AS student_is_alumni,
      CASE
        WHEN s.is_alumni = true THEN (
          SELECT COUNT(DISTINCT aa.present_date)::int
          FROM public.alumni_attendance aa
          WHERE aa.student_id = s.id
            AND aa.present_date BETWEEN v_month_start AND v_month_end
            AND NOT EXISTS (
              SELECT 1
              FROM public.mess_leaves ml
              WHERE ml.hostel_id = p_hostel_id
                AND aa.present_date BETWEEN ml.start_date AND ml.end_date
            )
        )
        ELSE GREATEST(
          0,
          v_days_in_month
          - COALESCE(stud_abs.absent_count, 0)
          - v_mess_leave_days
        )
      END AS present_days
    FROM public.students s
    LEFT JOIN (
      SELECT
        a.student_id,
        COUNT(DISTINCT a.absent_date)::int AS absent_count
      FROM public.absences a
      JOIN public.students s_abs ON s_abs.id = a.student_id
      WHERE s_abs.hostel_id = p_hostel_id
        AND a.absent_date >= v_billing_start
        AND a.absent_date <= v_month_end
        AND NOT EXISTS (
          SELECT 1
          FROM public.mess_leaves ml
          WHERE ml.hostel_id = p_hostel_id
            AND a.absent_date BETWEEN ml.start_date AND ml.end_date
        )
      GROUP BY a.student_id
    ) stud_abs ON stud_abs.student_id = s.id
    WHERE s.hostel_id = p_hostel_id
  ) t;

  v_total_present_days :=
    COALESCE(v_active_present_days, 0) + COALESCE(v_deleted_present_days, 0);

  IF v_total_present_days <= 0 THEN
    RETURN jsonb_build_object(
      'error',
      'No present days recorded for any student this month.'
    );
  END IF;

  v_mess_per_day := CEIL((v_mess_total / v_total_present_days)::numeric);

  IF v_permanent_count > 0 THEN
    v_common_per_student := CEIL((v_common_total / v_permanent_count)::numeric);
  ELSE
    v_common_per_student := 0;
  END IF;

  v_allowance_per_student := CEIL(v_allowance_total);
  v_room_rent_per_student := CEIL(v_room_rent_total);

  -- Upsert bills for active students.
  FOR v_student_rec IN
    SELECT *
    FROM jsonb_to_recordset(v_attendance) AS x (
      student_id uuid,
      student_name text,
      student_room_no text,
      student_is_alumni boolean,
      present_days int
    )
  LOOP
    v_student_present_days := v_student_rec.present_days;
    v_is_alumni := COALESCE(v_student_rec.student_is_alumni, false);
    v_mess_portion := CEIL((v_mess_per_day * v_student_present_days)::numeric);

    IF v_is_alumni THEN
      v_bill_amount := GREATEST(0, v_mess_portion);

      INSERT INTO public.bills (
        student_id,
        hostel_id,
        month,
        present_days,
        amount,
        status,
        mess_amount,
        common_amount,
        allowance_amount,
        room_rent_amount,
        student_name,
        student_is_alumni,
        student_room_no
      )
      VALUES (
        v_student_rec.student_id,
        p_hostel_id,
        v_month_start,
        v_student_present_days,
        v_bill_amount,
        'unpaid',
        v_mess_portion,
        0,
        0,
        0,
        v_student_rec.student_name,
        true,
        v_student_rec.student_room_no
      )
      ON CONFLICT (student_id, month) DO UPDATE
      SET
        present_days = EXCLUDED.present_days,
        amount = EXCLUDED.amount,
        mess_amount = EXCLUDED.mess_amount,
        common_amount = EXCLUDED.common_amount,
        allowance_amount = EXCLUDED.allowance_amount,
        room_rent_amount = EXCLUDED.room_rent_amount,
        student_name = EXCLUDED.student_name,
        student_is_alumni = EXCLUDED.student_is_alumni,
        student_room_no = EXCLUDED.student_room_no
      WHERE bills.status = 'unpaid'
        AND bills.hostel_id = p_hostel_id;
    ELSE
      v_bill_amount := GREATEST(
        0,
        v_mess_portion + v_common_per_student + v_allowance_per_student
      );

      INSERT INTO public.bills (
        student_id,
        hostel_id,
        month,
        present_days,
        amount,
        status,
        mess_amount,
        common_amount,
        allowance_amount,
        room_rent_amount,
        student_name,
        student_is_alumni,
        student_room_no
      )
      VALUES (
        v_student_rec.student_id,
        p_hostel_id,
        v_month_start,
        v_student_present_days,
        v_bill_amount,
        'unpaid',
        v_mess_portion,
        v_common_per_student,
        v_allowance_per_student,
        v_room_rent_per_student,
        v_student_rec.student_name,
        false,
        v_student_rec.student_room_no
      )
      ON CONFLICT (student_id, month) DO UPDATE
      SET
        present_days = EXCLUDED.present_days,
        amount = EXCLUDED.amount,
        mess_amount = EXCLUDED.mess_amount,
        common_amount = EXCLUDED.common_amount,
        allowance_amount = EXCLUDED.allowance_amount,
        room_rent_amount = EXCLUDED.room_rent_amount,
        student_name = EXCLUDED.student_name,
        student_is_alumni = EXCLUDED.student_is_alumni,
        student_room_no = EXCLUDED.student_room_no
      WHERE bills.status = 'unpaid'
        AND bills.hostel_id = p_hostel_id;
    END IF;

    IF FOUND THEN
      v_bills_inserted := v_bills_inserted + 1;
    END IF;
  END LOOP;

  -- Keep unpaid preserved bills from deleted students consistent on regeneration.
  UPDATE public.bills b
  SET
    mess_amount = CEIL((v_mess_per_day * GREATEST(b.present_days, 0))::numeric),
    common_amount = CASE
      WHEN COALESCE(b.student_is_alumni, false) THEN 0
      ELSE v_common_per_student
    END,
    allowance_amount = CASE
      WHEN COALESCE(b.student_is_alumni, false) THEN 0
      ELSE v_allowance_per_student
    END,
    room_rent_amount = CASE
      WHEN COALESCE(b.student_is_alumni, false) THEN 0
      ELSE v_room_rent_per_student
    END,
    amount = CASE
      WHEN COALESCE(b.student_is_alumni, false) THEN GREATEST(
        0,
        CEIL((v_mess_per_day * GREATEST(b.present_days, 0))::numeric)
      )
      ELSE GREATEST(
        0,
        CEIL((v_mess_per_day * GREATEST(b.present_days, 0))::numeric)
        + v_common_per_student
        + v_allowance_per_student
      )
    END
  WHERE b.hostel_id = p_hostel_id
    AND b.month = v_month_start
    AND b.student_id IS NULL
    AND b.status = 'unpaid';

  GET DIAGNOSTICS v_deleted_updated = ROW_COUNT;
  v_bills_inserted := v_bills_inserted + v_deleted_updated;

  RETURN jsonb_build_object(
    'success', true,
    'bills_inserted', v_bills_inserted,
    'total_expense', v_total_expense,
    'mess_total', v_mess_total,
    'common_total', v_common_total,
    'allowance_total', v_allowance_total,
    'room_rent_total', v_room_rent_total,
    'total_present_days', v_total_present_days,
    'mess_per_day_cost', v_mess_per_day,
    'common_per_student', v_common_per_student,
    'allowance_per_student', v_allowance_per_student,
    'room_rent_per_student', v_room_rent_per_student,
    'permanent_students', v_permanent_count,
    'alumni_students', v_student_count - v_permanent_count
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.generate_monthly_bills(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_monthly_bills(uuid, date) TO authenticated;

COMMIT;
