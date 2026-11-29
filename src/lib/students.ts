        isAlumni: params.isAlumni === true,
        attendanceDates: params.attendanceDates ?? [],
      }),
    }
  );

  let data: {
    success?: boolean;
    studentId?: string;
    isAlumni?: boolean;
    error?: string;
    message?: string;
  };

  try {
    data = await response.json();
  } catch {
    throw new Error('Could not read the server response.');
  }

  if (!response.ok || !data?.success) {
    throw new Error(data?.error || data?.message || 'Failed to create student');
  }

  if (!data.studentId) {
    throw new Error('Student was created, but no student ID was returned.');
  }

  if (params.isAlumni === true && data.isAlumni !== true) {
    throw new Error(
      'The server did not confirm alumni registration. Check the student list before retrying and update the create-student Edge Function.'
    );
  }

  return { studentId: data.studentId };
}

/**
 * Bulk creates student accounts.
 */
export async function bulkCreateStudents(
  hostelId: string,
  students: string[],
  providedToken?: string
): Promise<BulkCreateStudentsResult[]> {
  const token = await getValidAccessToken() || providedToken;

  if (!token || token.startsWith('sb_publishable_')) {
    throw new Error(
      'Your session has expired. Please sign out and sign in again.'
    );
  }

  const { data, error: fnError } =
    await supabase.functions.invoke('bulk-create-students', {
      body: { hostelId, students },
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

  if (fnError) {
    throw new Error(
      await extractErrorMessage(fnError, data, 'Failed to bulk create students')
    );
  }

  if (!data?.success) {
    throw new Error(data?.error || 'Failed to bulk create students');
  }

  return data.results || [];
}

/**
 * Deletes a student account.
 */
export async function deleteStudentAccount(
  studentId: string,
  providedToken?: string
): Promise<void> {
  const token = await getValidAccessToken() || providedToken;

  if (!token || token.startsWith('sb_publishable_')) {
    throw new Error(
      'Your session has expired. Please sign out and sign in again.'
    );
  }

  const { data, error: fnError } =
    await supabase.functions.invoke('delete-student', {
      body: { studentId },
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

  if (fnError) {
    throw new Error(
      await extractErrorMessage(
        fnError,
        data,
        'Could not remove this student. Please try again.'
      )
    );
  }

  if (!data?.success) {
    throw new Error(
      data?.error || 'Could not remove this student. Please try again.'
    );
  }
}