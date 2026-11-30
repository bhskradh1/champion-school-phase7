'use client';

import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Edit3, Mail, Phone, Plus, RefreshCw, Search, ShieldCheck, Trash2, UserRound, X } from 'lucide-react';
import ApprovalActions from '@/components/approval-actions';
import { createClient } from '@/lib/supabase/client';

type Option = { id: string; name: string; grade?: number; class_id?: string; academic_year_id?: string; is_current?: boolean };
type Student = {
  id: string; full_name: string; email: string | null; phone: string | null;
  is_active: boolean; created_at: string;
  enrollment?: { id: string; class_id: string; section_id: string; academic_year_id: string; admission_no: string | null; roll_no: number | null; is_active: boolean };
};
type Request = {
  id: string; student_id: string; created_at: string; requested_class: string; requested_section: string;
  student?: { full_name: string; email: string | null };
};

// Only this many rows are drawn at first; "Show more" adds the next batch.
// (Drawing 500+ table rows at once is what made this page feel heavy.)
const PAGE_SIZE = 50;

export default function StudentManagement({
  students, classes, sections, years, requests, canManage, page, pageSize, totalStudents, initialQuery
}: {
  students: Student[]; classes: Option[]; sections: Option[]; years: Option[]; requests: Request[]; canManage: boolean;
  page: number; pageSize: number; totalStudents: number; initialQuery: string;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [editing, setEditing] = useState<Student | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  // Typing stays responsive: the list re-filters after the keystroke is painted.
  const deferredQuery = useDeferredValue(query);

  // Search is executed by Postgres; debounce navigation to avoid a request per keystroke.
  useEffect(() => {
    if (query.trim() === initialQuery) return;
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim().slice(0, 80));
      params.set('page', '1');
      window.location.assign(`/students?${params.toString()}`);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [query, initialQuery]);

  // Built once, instead of searching the class/section arrays for every student on every keystroke.
  const classById = useMemo(() => new Map(classes.map(c => [c.id, c] as const)), [classes]);
  const sectionById = useMemo(() => new Map(sections.map(s => [s.id, s] as const)), [sections]);

  const filtered = useMemo(() => {
    const needle = deferredQuery.toLowerCase();
    if (!needle) return students;
    return students.filter(s => {
      const e = s.enrollment;
      const c = e ? classById.get(e.class_id) : undefined;
      const sec = e ? sectionById.get(e.section_id) : undefined;
      const hay = [s.full_name, s.email, s.phone, e?.admission_no, String(e?.roll_no ?? ''), c?.name, sec?.name].join(' ').toLowerCase();
      return hay.includes(needle);
    });
  }, [students, deferredQuery, classById, sectionById]);

  return <div>
    <div className="student-toolbar">
      <div className="search wide"><Search size={18}/><input value={query} onChange={e => { setQuery(e.target.value); setVisibleCount(PAGE_SIZE); }} placeholder="Search student name…"/></div>
      {canManage && <button className="primary-btn" onClick={() => setShowAdd(true)}><Plus size={17}/> Register student</button>}
    </div>

    {requests.length > 0 && <section className="panel pending-panel">
      <div className="panel-head"><div><h3>Pending registrations</h3><p>Requests are visible only to admins or teachers authorized for the requested class/section.</p></div><ShieldCheck size={18}/></div>
      <div className="pending-cards">{requests.map(r => <div className="pending-card" key={r.id}>
        <div className="avatar student">{(r.student?.full_name || 'Student').split(' ').map(x=>x[0]).slice(0,2).join('')}</div>
        <div className="person"><strong>{r.student?.full_name || 'Student'}</strong><span>{r.student?.email || 'No email'} · Class {r.requested_class} · {r.requested_section}</span></div>
        <ApprovalActions id={r.id} status={(r as any).status} isAdmin={canManage}/>
      </div>)}</div>
    </section>}

    <section className="panel">
      <div className="panel-head"><div><h3>Student directory</h3><p>{totalStudents.toLocaleString()} students · Showing {students.length ? (page - 1) * pageSize + 1 : 0}–{(page - 1) * pageSize + students.length} · {canManage ? 'Admin management enabled' : 'Teaching-scope access'}</p></div><div className="security-chip"><CheckCircle2 size={15}/> RLS protected</div></div>
      <div className="table-wrap">
        <div className="table-head student-head"><span>STUDENT</span><span>CLASS / SECTION</span><span>ADMISSION</span><span>CONTACT</span><span>STATUS</span><span/></div>
        {filtered.slice(0, visibleCount).map(s => {
          const e=s.enrollment, c=e?classById.get(e.class_id):undefined, sec=e?sectionById.get(e.section_id):undefined;
          return <div className="table-row student-row" key={s.id}>
            <div className="person-inline"><div className="avatar student">{s.full_name.split(' ').map(x=>x[0]).slice(0,2).join('')}</div><div><strong>{s.full_name}</strong><span>{s.email || 'No email'}</span></div></div>
            <strong>{c ? `Class ${c.grade ?? ''} · ${sec?.name || '—'}` : 'Not assigned'}</strong>
            <span className="muted">{e?.admission_no || '—'} {e?.roll_no != null ? `· Roll ${e.roll_no}` : ''}</span>
            <span className="muted">{s.phone || '—'}</span>
            <span className={'status '+(s.is_active ? 'approved' : 'pending')}>{s.is_active ? 'active' : 'inactive'}</span>
            {canManage ? <button className="icon-btn plain" title="Edit student" onClick={() => setEditing(s)}><Edit3 size={16}/></button> : <span/>}
          </div>
        })}
        {filtered.length===0 && <div className="loading-row">No students match your search.</div>}
        {totalStudents > pageSize && <div className="loading-row" style={{display:'flex',justifyContent:'center',gap:12,alignItems:'center'}}>
          {page > 1 && <Link className="secondary-btn" href={`/students?page=${page - 1}${initialQuery ? `&q=${encodeURIComponent(initialQuery)}` : ''}`}>Previous</Link>}
          <span className="muted">Page {page} of {Math.max(1, Math.ceil(totalStudents / pageSize))}</span>
          {page * pageSize < totalStudents && <Link className="secondary-btn" href={`/students?page=${page + 1}${initialQuery ? `&q=${encodeURIComponent(initialQuery)}` : ''}`}>Next</Link>}
        </div>}
      </div>
    </section>

    {(showAdd || editing) && <StudentModal
      mode={showAdd ? 'add' : 'edit'}
      student={editing}
      classes={classes}
      sections={sections}
      years={years}
      onClose={() => { setShowAdd(false); setEditing(null); }}
    />}
  </div>;
}

function StudentModal({mode,student,classes,sections,years,onClose}:{mode:'add'|'edit';student:Student|null;classes:Option[];sections:Option[];years:Option[];onClose:()=>void}) {
  const router=useRouter();
  const initialYear = student?.enrollment?.academic_year_id || years.find(y=>y.is_current)?.id || years[0]?.id || '';
  const [yearId,setYearId]=useState(initialYear);
  const [classId,setClassId]=useState(student?.enrollment?.class_id || '');
  const [sectionId,setSectionId]=useState(student?.enrollment?.section_id || '');
  const [name,setName]=useState(student?.full_name || '');
  const [email,setEmail]=useState(student?.email || '');
  const [phone,setPhone]=useState(student?.phone || '');
  const [admissionNo,setAdmissionNo]=useState(student?.enrollment?.admission_no || '');
  const [rollNo,setRollNo]=useState(student?.enrollment?.roll_no?.toString() || '');
  const [active,setActive]=useState(student?.is_active ?? true);
  const [details,setDetails]=useState({student_code:'',date_of_birth:'',gender:'',address:'',guardian_name:'',guardian_relation:'',guardian_phone:'',guardian_email:''});
  const setD=(k:string,v:string)=>setDetails(d=>({...d,[k]:v}));
  useEffect(()=>{
    if(mode!=='edit'||!student) return;
    const sb=createClient(); if(!sb) return;
    sb.from('student_details').select('student_code,date_of_birth,gender,address,guardian_name,guardian_relation,guardian_phone,guardian_email').eq('student_id',student.id).maybeSingle().then(({data})=>{
      if(data) setDetails({student_code:data.student_code||'',date_of_birth:data.date_of_birth||'',gender:data.gender||'',address:data.address||'',guardian_name:data.guardian_name||'',guardian_relation:data.guardian_relation||'',guardian_phone:data.guardian_phone||'',guardian_email:data.guardian_email||''});
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const availableClasses=classes.filter(c=>!c.academic_year_id || c.academic_year_id===yearId);

  function changeYear(v:string){setYearId(v); const still=classes.some(c=>c.id===classId && (!c.academic_year_id || c.academic_year_id===v)); if(!still){setClassId('');setSectionId('');}}
  const availableSections=sections.filter(s=>s.class_id===classId);
  function changeClass(v:string){setClassId(v); if(!sections.some(s=>s.id===sectionId && s.class_id===v)) setSectionId('');}
  async function save(){
    setBusy(true);setError('');
    try{
      const res=await fetch('/api/admin/students',{method:mode==='add'?'POST':'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        student_id:student?.id,full_name:name,email,phone,class_id:classId,section_id:sectionId,academic_year_id:yearId,admission_no:admissionNo,roll_no:rollNo,is_active:active
      })});
      const data=await res.json();
      if(!res.ok) throw new Error(data.error||'Could not save student.');
      // Personal details (date of birth, guardian, address...) are stored separately.
      const sb=createClient();
      const sid=data.student_id||student?.id;
      if(sb&&sid){
        const {error:detailsError}=await sb.from('student_details').upsert({student_id:sid,student_code:details.student_code.trim()||null,date_of_birth:details.date_of_birth||null,gender:details.gender||null,address:details.address.trim()||null,guardian_name:details.guardian_name.trim()||null,guardian_relation:details.guardian_relation.trim()||null,guardian_phone:details.guardian_phone.trim()||null,guardian_email:details.guardian_email.trim()||null,updated_at:new Date().toISOString()},{onConflict:'student_id'});
        if(detailsError) throw new Error('The student was saved, but the personal details were not: '+(detailsError.message.includes('uq_student_details_code')?'that Student ID is already used by another student.':detailsError.message));
      }
      router.refresh();
      onClose();
    }catch(e:any){setError(e.message)}finally{setBusy(false)}
  }
  async function remove(){
    if(!student) return;
    if(!window.confirm(`Permanently delete ${student.full_name}?\n\nTheir login, attendance, submissions and results will be removed. This cannot be undone.`)) return;
    setBusy(true);setError('');
    try{
      const res=await fetch('/api/admin/users',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({user_id:student.id})});
      const data=await res.json().catch(()=>({}));
      if(!res.ok) throw new Error(data.error||'Could not delete this student.');
      router.refresh();
      onClose();
    }catch(e:any){setError(e.message)}finally{setBusy(false)}
  }
  return <div className="modal-backdrop" onMouseDown={e=>{if(e.currentTarget===e.target)onClose()}}>
    <div className="modal-card">
      <div className="modal-head"><div><span className="section-kicker">{mode==='add'?'NEW REGISTRATION':'STUDENT PROFILE'}</span><h2>{mode==='add'?'Register student':'Edit student'}</h2><p>{mode==='add'?'An invitation will be emailed to the student.':'Update profile, enrollment and active status.'}</p></div><button className="icon-btn plain" onClick={onClose}><X size={19}/></button></div>
      <div className="form-grid">
        <label>Full name<input value={name} onChange={e=>setName(e.target.value)} placeholder="Student full name"/></label>
        <label>Email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="student@example.com" disabled={mode==='edit'}/></label>
        <label>Phone<input value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+977 …"/></label>
        <label>Admission no.<input value={admissionNo} onChange={e=>setAdmissionNo(e.target.value)} placeholder="CES-2083-001"/></label>
        <label>Academic year<select value={yearId} onChange={e=>changeYear(e.target.value)}><option value="">Select year</option>{years.map(y=><option key={y.id} value={y.id}>{y.name}{y.is_current?' · current':''}</option>)}</select></label>
        <label>Class<select value={classId} onChange={e=>changeClass(e.target.value)}><option value="">Select class</option>{availableClasses.map(c=><option key={c.id} value={c.id}>Class {c.grade} · {c.name}</option>)}</select></label>
        <label>Section<select value={sectionId} onChange={e=>setSectionId(e.target.value)} disabled={!classId}><option value="">Select section</option>{availableSections.map(s=><option key={s.id} value={s.id}>{s.name}{s.name===student?.enrollment?.section_id?'':''}</option>)}</select></label>
        <label>Roll no.<input type="number" min="0" value={rollNo} onChange={e=>setRollNo(e.target.value)} placeholder="1"/></label>
      </div>
      <h4 style={{margin:'16px 0 8px'}}>Personal &amp; guardian details</h4>
      <div className="form-grid">
        <label>Student ID<input value={details.student_code} onChange={e=>setD('student_code',e.target.value)} placeholder="CES-2083-001"/></label>
        <label>Date of birth<input type="date" value={details.date_of_birth} onChange={e=>setD('date_of_birth',e.target.value)}/></label>
        <label>Gender<select value={details.gender} onChange={e=>setD('gender',e.target.value)}><option value="">Select</option><option value="male">Male</option><option value="female">Female</option><option value="other">Other</option></select></label>
        <label>Address<input value={details.address} onChange={e=>setD('address',e.target.value)}/></label>
        <label>Guardian name<input value={details.guardian_name} onChange={e=>setD('guardian_name',e.target.value)}/></label>
        <label>Relation<input value={details.guardian_relation} onChange={e=>setD('guardian_relation',e.target.value)} placeholder="Father, Mother…"/></label>
        <label>Guardian phone<input value={details.guardian_phone} onChange={e=>setD('guardian_phone',e.target.value)}/></label>
        <label>Guardian email<input type="email" value={details.guardian_email} onChange={e=>setD('guardian_email',e.target.value)}/></label>
      </div>
      {mode==='edit' && <label className="toggle-row"><input type="checkbox" checked={active} onChange={e=>setActive(e.target.checked)}/><span><strong>Active student</strong><small>Inactive students remain in history but are not treated as current.</small></span></label>}
      {mode==='add' && <div className="form-note"><Mail size={15}/> The student will receive a secure Supabase invitation. Never share the service-role key with the browser.</div>}
      {error&&<div className="form-error">{error}</div>}
      <div className="modal-actions">{mode==='edit'&&student&&<button className="secondary-btn danger" style={{marginRight:'auto'}} onClick={remove} disabled={busy}><Trash2 size={15}/> Delete student</button>}<button className="secondary-btn" onClick={onClose} disabled={busy}>Cancel</button><button className="primary-btn" onClick={save} disabled={busy}>{busy?<RefreshCw className="spin" size={15}/>:<UserRound size={15}/>} {busy?'Saving…':mode==='add'?'Create & invite':'Save changes'}</button></div>
    </div>
  </div>
}
