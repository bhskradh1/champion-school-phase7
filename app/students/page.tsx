import Link from 'next/link';
import { ArrowLeft, ShieldCheck } from 'lucide-react';

import Sidebar from '@/components/sidebar';
import StudentManagement from '@/components/student-management';
import { getCurrentUser } from '@/lib/auth/current-user';
import { getSchoolReferenceData } from '@/lib/supabase/cache';

export default async function StudentsPage({ searchParams }: { searchParams: Promise<{ page?: string; q?: string }> }) {
  const params = await searchParams;
  const pageSize = 40;
  const page = Math.max(1, Math.min(10000, Number.parseInt(params.page || '1', 10) || 1));
  const query = (params.q || '').trim().slice(0, 80);
  const auth = await getCurrentUser();

  const {
    supabase,
    userId,
    profile,
  } = auth;

  /*
   * Demo/fallback mode
   */
  if (!supabase) {
    return (
      <Shell
        canManage={true}
        students={[]}
        classes={[
          {
            id: 'c8',
            name: 'Grade 8',
            grade: 8,
          },
          {
            id: 'c9',
            name: 'Grade 9',
            grade: 9,
          },
        ]}
        sections={[
          {
            id: 's8a',
            name: 'A',
            class_id: 'c8',
          },
          {
            id: 's9a',
            name: 'A',
            class_id: 'c9',
          },
        ]}
        years={[
          {
            id: 'y1',
            name: '2083 BS / 2026-27',
            is_current: true,
          },
        ]}
        requests={[]}
        page={1}
        pageSize={40}
        totalStudents={0}
        initialQuery=""
      />
    );
  }

  /*
   * No authenticated user.
   */
  if (!userId) {
    return (
      <Shell
        canManage={false}
        students={[]}
        classes={[]}
        sections={[]}
        years={[]}
        requests={[]}
        page={1}
        pageSize={pageSize}
        totalStudents={0}
        initialQuery={query}
      />
    );
  }

  const canManage =
    profile?.role === 'admin' &&
    profile?.is_active === true;

  /*
   * Start reference data and all student queries
   * at the same time.
   *
   * This avoids unnecessary sequential waits.
   */
  const [
    reference,
    studentsResult,
    requestsResult,
  ] = await Promise.all([
    getSchoolReferenceData(),

    (async () => {
      let studentQuery = supabase
        .from('profiles')
        .select('id,full_name,email,phone,is_active,created_at', { count: 'exact' })
        .eq('role', 'student');
      if (query) studentQuery = studentQuery.ilike('full_name', `%${query.replace(/[%,()]/g, '')}%`);
      return studentQuery.order('full_name').range((page - 1) * pageSize, page * pageSize - 1);
    })(),

    supabase
      .from('student_approval_requests')
      .select(`
        id,
        student_id,
        status,
        created_at,
        requested_class,
        requested_section,
        student:profiles!student_approval_requests_student_id_fkey(
          full_name,
          email
        )
      `)
      .in('status', ['pending', 'teacher_approved'])
      .order('created_at', {
        ascending: false,
      })
      .limit(20),
  ]);

  const students =
    studentsResult.data || [];

  const studentIds = students.map((student) => student.id);
  const { data: enrollments } = studentIds.length
    ? await supabase
        .from('student_enrollments')
        .select('id,student_id,class_id,section_id,academic_year_id,admission_no,roll_no,is_active')
        .in('student_id', studentIds)
        .order('created_at', { ascending: false })
    : { data: [] as any[] };

  const requests =
    requestsResult.data || [];

  /*
   * Fast student -> enrollment lookup.
   *
   * This avoids doing:
   *
   * enrollments.find(...)
   *
   * for every student.
   */
  const enrollmentByStudentId =
    new Map<string, any>();

  for (const enrollment of (enrollments || [])) {
    if (
      !enrollmentByStudentId.has(
        enrollment.student_id
      )
    ) {
      enrollmentByStudentId.set(
        enrollment.student_id,
        enrollment
      );
    }
  }

  const rows = students.map(
    (student) => ({
      ...student,
      enrollment:
        enrollmentByStudentId.get(
          student.id
        ),
    })
  );

  return (
    <Shell
      canManage={canManage}
      students={rows}
      classes={reference.classes}
      sections={reference.sections}
      years={reference.years}
      requests={requests}
      page={page}
      pageSize={pageSize}
      totalStudents={studentsResult.count || 0}
      initialQuery={query}
    />
  );
}

function Shell({
  canManage,
  students,
  classes,
  sections,
  years,
  requests,
  page,
  pageSize,
  totalStudents,
  initialQuery,
}: {
  canManage: boolean;
  students: any[];
  classes: any[];
  sections: any[];
  years: any[];
  requests: any[];
  page: number;
  pageSize: number;
  totalStudents: number;
  initialQuery: string;
}) {
  return (
    <div className="app-shell">
      <Sidebar
        role={
          canManage
            ? 'admin'
            : 'teacher'
        }
      />

      <main className="main">
        <div className="content">
          <div className="page-head">
            <div>
              <Link
                href="/dashboard"
                className="back-link"
              >
                <ArrowLeft size={16} />
                Dashboard
              </Link>

              <h1>Students</h1>

              <p>
                {canManage
                  ? 'Register students, manage enrollment and maintain the school directory.'
                  : 'Students visible here are limited by your teaching assignments.'}
              </p>
            </div>

            <div className="security-chip">
              <ShieldCheck size={16} />
              {students.length} visible
            </div>
          </div>

          <StudentManagement
            students={students}
            classes={classes}
            sections={sections}
            years={years}
            requests={requests}
            canManage={canManage}
            page={page}
            pageSize={pageSize}
            totalStudents={totalStudents}
            initialQuery={initialQuery}
          />
        </div>
      </main>
    </div>
  );
}
