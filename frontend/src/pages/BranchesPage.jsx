import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';
import Modal from '../components/Modal';

export default function BranchesPage({ embedded = false }) {
  const { showToast } = useToast();
  const [branches,setBranches]=useState([]);
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [addModalOpen,setAddModalOpen]=useState(false);
  const [form,setForm]=useState({name:'',location:'',status:'active'});

  const load=async()=>{ try { setLoading(true); const r=await api.getBranches(); setBranches(r.data||[]); } catch(e){showToast('Branches Failed',e.message,'error');} finally{setLoading(false);} };
  useEffect(()=>{load();},[]);
  const add=async()=>{ if (!form.name.trim()) { showToast('Branch Name Required','Enter a branch name before saving.','error'); return; } try { setSaving(true); await api.createBranch({...form,name:form.name.trim(),location:form.location.trim()}); setForm({name:'',location:'',status:'active'}); setAddModalOpen(false); await load(); showToast('Branch Added','Branch created successfully.'); } catch(e){showToast('Create Failed',e.message,'error');} finally{setSaving(false);} };
  const updateStatus=async(b,status)=>{ try { await api.updateBranch(b.branch_id,{status}); await load(); } catch(e){showToast('Update Failed',e.message,'error');} };

  return (
    <div className="space-y-6">
      {!embedded && (
        <section>
          <h1 className="text-2xl font-black text-slate-900">Branch Management</h1>
          <p className="text-sm text-slate-500">Create and manage branch locations.</p>
        </section>
      )}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setAddModalOpen(true)}
          className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-red-700"
        >
          Add Branch
        </button>
      </div>
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50"><tr><th className="p-3 text-left">Name</th><th className="p-3 text-left">Location</th><th className="p-3 text-left">Status</th><th className="p-3"></th></tr></thead>
          <tbody>{loading?<tr><td colSpan="4" className="p-6 text-slate-500">Loading branches…</td></tr>:branches.length===0?<tr><td colSpan="4" className="p-6 text-center text-slate-400">No branches found.</td></tr>:branches.map(b=><tr key={b.branch_id} className="border-t"><td className="p-3 font-bold">{b.name}</td><td className="p-3">{b.location||'—'}</td><td className="p-3 capitalize">{b.status}</td><td className="p-3 text-right"><button onClick={()=>updateStatus(b,b.status==='active'?'inactive':'active')} className="text-xs font-bold rounded-lg px-3 py-2 bg-slate-100">{b.status==='active'?'Deactivate':'Activate'}</button></td></tr>)}</tbody>
        </table>
      </div>

      <Modal
        open={addModalOpen}
        title="Add New Branch"
        onClose={() => { if (!saving) setAddModalOpen(false); }}
        footer={
          <>
            <button
              type="button"
              onClick={() => setAddModalOpen(false)}
              disabled={saving}
              className="rounded-lg bg-slate-100 px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-200 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={add}
              disabled={saving}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50"
            >
              {saving ? 'Adding…' : 'Add Branch'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label htmlFor="branch-name" className="mb-1 block text-xs font-bold uppercase text-slate-500">Branch Name</label>
            <input id="branch-name" aria-label="Branch name" placeholder="Enter branch name" value={form.name} onChange={e=>setForm(p=>({...p,name:e.target.value}))} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-500/20" />
          </div>
          <div>
            <label htmlFor="branch-location" className="mb-1 block text-xs font-bold uppercase text-slate-500">Location</label>
            <input id="branch-location" aria-label="Location" placeholder="Enter branch location" value={form.location} onChange={e=>setForm(p=>({...p,location:e.target.value}))} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-500/20" />
          </div>
          <div>
            <label htmlFor="branch-status" className="mb-1 block text-xs font-bold uppercase text-slate-500">Status</label>
            <select id="branch-status" aria-label="Status" value={form.status} onChange={e=>setForm(p=>({...p,status:e.target.value}))} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-500/20"><option value="active">Active</option><option value="inactive">Inactive</option></select>
          </div>
        </div>
      </Modal>
    </div>
  );
}
