BEGIN;

-- =====================================================
-- 1. ALUMNI STUDENT TYPE
-- =====================================================

ALTER TABLE public.students
ADD COLUMN IF NOT EXISTS is_alumni boolean NOT NULL DEFAULT false;


-- =====================================================
-- 2. ALUMNI ATTENDANCE TABLE
-- =====================================================

CREATE TABLE IF NOT EXISTS public.alumni_attendance (
    student_id uuid NOT NULL
        REFERENCES public.students(id)
        ON DELETE CASCADE,

    present_date date NOT NULL,

    PRIMARY KEY (student_id, present_date)
);

ALTER TABLE public.alumni_attendance
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.alumni_attendance
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, DELETE
ON public.alumni_attendance
TO authenticated;

GRANT SELECT, INSERT, DELETE
ON public.alumni_attendance
TO service_role;


-- =====================================================
-- 3. ALUMNI ATTENDANCE PERMISSIONS
-- =====================================================

CREATE OR REPLACE FUNCTION public.can_access_alumni_attendance(
    p_student_id uuid,
    p_date date,
    p_action text
)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.students s

        JOIN public.hostels h
            ON h.id = s.hostel_id

        WHERE s.id = p_student_id
        AND s.is_alumni = true

        AND (
            EXISTS (
                SELECT 1
                FROM public.wardens w

                WHERE w.id = auth.uid()
                AND w.hostel_id = s.hostel_id
            )

            OR (
                s.id = auth.uid()

                AND (
                    p_action = 'read'

                    OR (
                        p_date >
                            (now() AT TIME ZONE 'Asia/Kolkata')::date

                        AND p_date <= (
                            (now() AT TIME ZONE 'Asia/Kolkata')::date
                            + interval '1 month'
                        )::date

                        AND (
                            now() AT TIME ZONE 'Asia/Kolkata'
                        ) <= (
                            p_date - 1
                        ) + COALESCE(
                            h.absence_cutoff_time::time,
                            time '12:10'
                        )
                    )
                )
            )
        )

        AND (
            p_action <> 'insert'

            OR NOT EXISTS (
                SELECT 1
                FROM public.mess_leaves ml

                WHERE ml.hostel_id = s.hostel_id

                AND p_date BETWEEN
                    ml.start_date AND ml.end_date
            )
        )
    );
$$;

REVOKE ALL ON FUNCTION
public.can_access_alumni_attendance(uuid, date, text)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
public.can_access_alumni_attendance(uuid, date, text)
TO authenticated;


-- =====================================================
-- 4. ROW LEVEL SECURITY POLICIES
-- =====================================================

DROP POLICY IF EXISTS alumni_read
ON public.alumni_attendance;

CREATE POLICY alumni_read
ON public.alumni_attendance
FOR SELECT
TO authenticated
USING (
    public.can_access_alumni_attendance(
        student_id,
        present_date,
        'read'
    )
);


DROP POLICY IF EXISTS alumni_insert
ON public.alumni_attendance;

CREATE POLICY alumni_insert
ON public.alumni_attendance
FOR INSERT
TO authenticated
WITH CHECK (
    public.can_access_alumni_attendance(
        student_id,
        present_date,
        'insert'
    )
);


DROP POLICY IF EXISTS alumni_delete
ON public.alumni_attendance;

CREATE POLICY alumni_delete
ON public.alumni_attendance
FOR DELETE
TO authenticated
USING (
    public.can_access_alumni_attendance(
        student_id,
        present_date,
        'delete'
    )
);


-- =====================================================
-- 5. PROTECT STUDENT CLASSIFICATION
-- =====================================================

CREATE OR REPLACE FUNCTION public.guard_alumni_type()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN

    IF TG_OP = 'UPDATE' THEN

        IF NEW.is_alumni IS DISTINCT FROM OLD.is_alumni THEN

            RAISE EXCEPTION
                'Student type is fixed at registration';

        END IF;

    ELSIF NEW.is_alumni
        AND current_user NOT IN (
            'postgres',
            'supabase_admin',
            'service_role'
        )
    THEN

        RAISE EXCEPTION
            'Alumni must be registered by the server';

    END IF;

    RETURN NEW;

END;
$$;


DROP TRIGGER IF EXISTS guard_alumni_type
ON public.students;

CREATE TRIGGER guard_alumni_type
BEFORE INSERT OR UPDATE OF is_alumni
ON public.students
FOR EACH ROW
EXECUTE FUNCTION public.guard_alumni_type();


-- =====================================================
-- 6. REGISTER ALUMNI WITH ATTENDANCE
-- =====================================================

DROP FUNCTION IF EXISTS
public.register_alumni_with_attendance(
    uuid, uuid, uuid, text, date[]
);

CREATE OR REPLACE FUNCTION public.register_alumni_with_attendance(
    p_student_id uuid,
    p_hostel_id uuid,
    p_warden_id uuid,
    p_full_name text,
    p_phone text,
    p_dates date[]
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN

    -- Verify warden belongs to this hostel

    IF NOT EXISTS (
        SELECT 1
        FROM public.wardens

        WHERE id = p_warden_id
        AND hostel_id = p_hostel_id
    ) THEN

        RAISE EXCEPTION
            'Not authorized to add alumni to this hostel';

    END IF;


    -- Validate alumni details

    IF p_full_name IS NULL
        OR btrim(p_full_name) = ''
        OR p_dates IS NULL
        OR cardinality(p_dates) > 366
        OR array_position(p_dates, NULL) IS NOT NULL
    THEN

        RAISE EXCEPTION 'Invalid alumni details';

    END IF;


    -- Prevent attendance on mess leave days

    IF EXISTS (
        SELECT 1
        FROM unnest(p_dates) AS d(day)

        JOIN public.mess_leaves ml
            ON ml.hostel_id = p_hostel_id

            AND d.day BETWEEN
                ml.start_date AND ml.end_date
    ) THEN

        RAISE EXCEPTION
            'A selected date is a mess leave';

    END IF;


    -- Create alumni student record

    INSERT INTO public.students (
        id,
        hostel_id,
        full_name,
        phone,
        is_alumni
    )

    VALUES (
        p_student_id,
        p_hostel_id,
        btrim(p_full_name),
        p_phone,
        true
    );


    -- Save selected attendance dates

    INSERT INTO public.alumni_attendance (
        student_id,
        present_date
    )

    SELECT DISTINCT
        p_student_id,
        d.day

    FROM unnest(p_dates) AS d(day);

END;
$$;


REVOKE ALL ON FUNCTION
public.register_alumni_with_attendance(
    uuid, uuid, uuid, text, text, date[]
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.register_alumni_with_attendance(
    uuid, uuid, uuid, text, text, date[]
)
TO service_role;


-- =====================================================
-- 7. MONTHLY BILL GENERATION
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
    v_total_present_days int;

    v_mess_per_day numeric;
    v_common_per_student numeric;
    v_allowance_per_student numeric;
    v_room_rent_per_student numeric;

    v_student_count int;
    v_permanent_count int;

    v_days_in_month int := 31;

    v_month_start date;
    v_month_end date;
    v_billing_start date;

    v_bills_inserted int := 0;

    v_student_rec record;
    v_student_present_days int;

    v_mess_portion numeric;
    v_bill_amount numeric;

    v_is_alumni boolean;
    v_attendance jsonb;

BEGIN

    -- =================================================
    -- VERIFY WARDEN
    -- =================================================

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


    -- =================================================
    -- EXISTING 31-DAY BILLING PERIOD
    -- =================================================

    v_month_start :=
        date_trunc('month', p_month)::date;

    v_month_end := (
        date_trunc('month', p_month)
        + interval '1 month'
        - interval '1 day'
    )::date;

    v_billing_start := v_month_end - 30;


    -- =================================================
    -- EXISTING EXPENSE CALCULATION
    -- =================================================

    SELECT

        COALESCE(
            SUM(
                CASE
                    WHEN type = 'mess_bill'
                    THEN amount
                    ELSE 0
                END
            ),
            0
        ),

        COALESCE(
            SUM(
                CASE
                    WHEN type = 'common_bill'
                    THEN amount
                    ELSE 0
                END
            ),
            0
        ),

        COALESCE(
            SUM(
                CASE
                    WHEN type = 'allowance'
                    THEN amount
                    ELSE 0
                END
            ),
            0
        ),

        COALESCE(
            SUM(
                CASE
                    WHEN type = 'room_rent'
                    THEN amount
                    ELSE 0
                END
            ),
            0
        )

    INTO

        v_mess_total,
        v_common_total,
        v_allowance_total,
        v_room_rent_total

    FROM public.expense_items

    WHERE hostel_id = p_hostel_id

    AND date_trunc('month', month) = v_month_start;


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


    -- =================================================
    -- COUNT ALL STUDENTS
    -- =================================================

    SELECT COUNT(*)

    INTO v_student_count

    FROM public.students

    WHERE hostel_id = p_hostel_id;


    IF v_student_count = 0 THEN

        RETURN jsonb_build_object(
            'error',
            'No students in this hostel.'
        );

    END IF;


    -- =================================================
    -- COUNT PERMANENT STUDENTS ONLY
    -- =================================================

    SELECT COUNT(*)

    INTO v_permanent_count

    FROM public.students

    WHERE hostel_id = p_hostel_id

    AND is_alumni IS NOT TRUE;


    -- =================================================
    -- ATTENDANCE CALCULATION
    --
    -- Permanent students:
    -- Existing attendance calculation unchanged.
    --
    -- Alumni:
    -- Count only explicitly selected attendance dates.
    -- =================================================

    SELECT

        COALESCE(
            jsonb_agg(to_jsonb(t)),
            '[]'::jsonb
        ),

        COALESCE(
            SUM(t.present_days),
            0
        )

    INTO

        v_attendance,
        v_total_present_days

    FROM (

        SELECT

            s.id AS student_id,

            s.is_alumni AS student_is_alumni,

            CASE

                WHEN s.is_alumni = true THEN (

                    SELECT COUNT(*)::int

                    FROM public.alumni_attendance aa

                    WHERE aa.student_id = s.id

                    AND aa.present_date BETWEEN
                        v_month_start AND v_month_end

                    AND NOT EXISTS (

                        SELECT 1

                        FROM public.mess_leaves ml

                        WHERE ml.hostel_id = p_hostel_id

                        AND aa.present_date BETWEEN
                            ml.start_date AND ml.end_date

                    )

                )

                ELSE

                    v_days_in_month

                    - COALESCE(
                        stud_abs.absent_count,
                        0
                    )

                    - COALESCE(
                        leave_days.leave_count,
                        0
                    )

            END AS present_days

        FROM public.students s


        -- Existing absence calculation

        LEFT JOIN (

            SELECT

                student_id,

                COUNT(*) AS absent_count

            FROM public.absences

            WHERE absent_date >= v_billing_start

            AND absent_date <= v_month_end

            GROUP BY student_id

        ) stud_abs

        ON stud_abs.student_id = s.id


        -- Existing mess leave calculation

        LEFT JOIN (

            SELECT

                s2.id AS student_id,

                COUNT(DISTINCT d.dt) AS leave_count

            FROM public.students s2

            CROSS JOIN generate_series(
                v_billing_start,
                v_month_end,
                interval '1 day'
            ) AS d(dt)

            JOIN public.mess_leaves ml

                ON d.dt::date >= ml.start_date

                AND d.dt::date <= ml.end_date

                AND ml.hostel_id = p_hostel_id

            WHERE s2.hostel_id = p_hostel_id

            GROUP BY s2.id

        ) leave_days

        ON leave_days.student_id = s.id


        WHERE s.hostel_id = p_hostel_id

    ) t;


    IF v_total_present_days <= 0 THEN

        RETURN jsonb_build_object(
            'error',
            'No present days recorded for any student this month.'
        );

    END IF;


    -- =================================================
    -- EXISTING MESS FEE FORMULA - UNCHANGED
    --
    -- Total mess expense / Total present days
    --
    -- Total present days now includes alumni.
    -- =================================================

    v_mess_per_day := CEIL(
        (v_mess_total / v_total_present_days)::numeric
    );


    -- =================================================
    -- COMMON BILL - PERMANENT STUDENTS ONLY
    -- =================================================

    IF v_permanent_count > 0 THEN

        v_common_per_student := CEIL(
            (v_common_total / v_permanent_count)::numeric
        );

    ELSE

        v_common_per_student := 0;

    END IF;


    -- =================================================
    -- PRESERVE EXISTING ALLOWANCE AND ROOM RENT
    -- =================================================

    v_allowance_per_student :=
        CEIL(v_allowance_total);

    v_room_rent_per_student :=
        CEIL(v_room_rent_total);


    -- =================================================
    -- GENERATE INDIVIDUAL STUDENT BILLS
    -- =================================================

    FOR v_student_rec IN

        SELECT *

        FROM jsonb_to_recordset(v_attendance)

        AS x (
            student_id uuid,
            student_is_alumni boolean,
            present_days int
        )

    LOOP

        v_student_present_days :=
            v_student_rec.present_days;


        v_is_alumni := COALESCE(
            v_student_rec.student_is_alumni,
            false
        );


        -- Existing individual mess fee formula

        v_mess_portion := CEIL(
            (
                v_mess_per_day
                * v_student_present_days
            )::numeric
        );


        -- =============================================
        -- ALUMNI BILL
        -- =============================================

        IF v_is_alumni THEN

            -- Alumni pay mess fees only

            v_bill_amount :=
                GREATEST(0, v_mess_portion);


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
                room_rent_amount

            )

            VALUES (

                v_student_rec.student_id,
                p_hostel_id,
                v_month_start,
                v_student_present_days,
                v_bill_amount,
                'unpaid',
                v_mess_portion,

                0, -- No common bill

                0, -- No allowance

                0  -- No room rent

            )

            ON CONFLICT (student_id, month)

            DO UPDATE SET

                present_days =
                    EXCLUDED.present_days,

                amount =
                    EXCLUDED.amount,

                mess_amount =
                    EXCLUDED.mess_amount,

                common_amount =
                    EXCLUDED.common_amount,

                allowance_amount =
                    EXCLUDED.allowance_amount,

                room_rent_amount =
                    EXCLUDED.room_rent_amount

            WHERE bills.status = 'unpaid'

            AND bills.hostel_id = p_hostel_id;


        -- =============================================
        -- PERMANENT STUDENT BILL
        -- EXISTING CALCULATION UNCHANGED
        -- =============================================

        ELSE

            v_bill_amount := GREATEST(

                0,

                v_mess_portion
                + v_common_per_student
                + v_allowance_per_student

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
                room_rent_amount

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
                v_room_rent_per_student

            )

            ON CONFLICT (student_id, month)

            DO UPDATE SET

                present_days =
                    EXCLUDED.present_days,

                amount =
                    EXCLUDED.amount,

                mess_amount =
                    EXCLUDED.mess_amount,

                common_amount =
                    EXCLUDED.common_amount,

                allowance_amount =
                    EXCLUDED.allowance_amount,

                room_rent_amount =
                    EXCLUDED.room_rent_amount

            WHERE bills.status = 'unpaid'

            AND bills.hostel_id = p_hostel_id;

        END IF;


        IF FOUND THEN

            v_bills_inserted :=
                v_bills_inserted + 1;

        END IF;

    END LOOP;


    -- =================================================
    -- RETURN BILL GENERATION RESULT
    -- =================================================

    RETURN jsonb_build_object(

        'success',
        true,

        'bills_inserted',
        v_bills_inserted,

        'total_expense',
        v_total_expense,

        'mess_total',
        v_mess_total,

        'common_total',
        v_common_total,

        'allowance_total',
        v_allowance_total,

        'room_rent_total',
        v_room_rent_total,

        'total_present_days',
        v_total_present_days,

        'mess_per_day_cost',
        v_mess_per_day,

        'common_per_student',
        v_common_per_student,

        'allowance_per_student',
        v_allowance_per_student,

        'room_rent_per_student',
        v_room_rent_per_student,

        'permanent_students',
        v_permanent_count,

        'alumni_students',
        v_student_count - v_permanent_count

    );

END;
$$;


-- =====================================================
-- 8. FUNCTION PERMISSIONS
-- =====================================================

REVOKE EXECUTE ON FUNCTION
public.generate_monthly_bills(uuid, date)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
public.generate_monthly_bills(uuid, date)
TO authenticated;


COMMIT;