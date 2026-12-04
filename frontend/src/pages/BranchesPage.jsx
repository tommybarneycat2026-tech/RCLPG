import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';

export default function BranchesPage() {
  const { showToast } = useToast();
  const [branches,setBranches]=useState([]);
  const [loading,setLoading]=useState(true);
  const [form,setForm]=useState({name:'',location:'',status:'active'});

  const load=async()=>{ try { setLoading(true); const r=await api.getBranches(); setBranches(r.data||[]); } catch(e){showToast('Branches Failed',e.message,'error');} finally{setLoading(false);} };
  useEffect(()=>{load();},[]);
  const add=async()=>{ try { await api.createBranch(form); setForm({name:'',location:'',status:'active'}); await load(); showToast('Branch Added','Branch created successfully.'); } catch(e){showToast('Create Failed',e.message,'error');} };
  const updateStatus=async(b,status)=>{ try { await api.updateBranch(b.branch_id,{status}); await load(); } catch(e){showToast('Update Failed',e.message,'error');} };

  return <div className="space-y-6"><section><h1 className="text-2xl font-black text-slate-900">Branch Management</h1><p class="text-sm text-slate-500">Create and manage branch locations.</p></section>
    <div className="bg-white border border-slate-200 rounded-2xl p-5 grid sm:grid-cols-4 gap-3">
      <input aria-label="Branch name" placeholder="Branch name" value={form.name} onChange={e=>setForm(p=>({...p,name:e.target.value}))} className="rounded-xl border px-3 py-2 text-sm" />
      <input aria-label="Location" placeholder="Location" value={form.location} onChange={e=>setForm(p=>({...p,location:e.target.value}))} className="rounded-xl border px-3 py-2 text-sm" />
      <select aria-label="Status" value={form.status} onChange={e=>setForm(p=>({...p,status:e.target.value}))} className="rounded-xl border px-3 py-2 text-sm"><option value="active">Active</option><option value="inactive">Inactive</option></select>
      <button onClick={add} className="rounded-xl bg-red-600 text-white text-sm font-bold">Add Branch</button>
    </div>
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden"><table className="w-full text-sm"><thead className="bg-slate-50"><tr><th className="p-3 text-left">Name</th><th className="p-3 text-left">Location</th><th className="p-3 text-left">Status</th><th className="p-3"></th></tr></thead><tbody>{loading?<tr><td colSpan="4" className="p-6 text-slate-500">Loading branches…</td></tr>:branches.map(b=><tr key={b.branch_id} className="border-t"><td className="p-3 font-bold">{b.name}</td><td className="p-3">{b.location||'—'}</td><td className="p-3 capitalize">{b.status}</td><td className="p-3 text-right"><button onClick={()=>updateStatus(b,b.status==='active'?'inactive':'active')} className="text-xs font-bold rounded-lg px-3 py-2 bg-slate-100">{b.status==='active'?'Deactivate':'Activate'}</button></td></tr>)}</tbody></table></div></div>;
}
