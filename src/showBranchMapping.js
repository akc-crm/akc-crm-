// One source of truth: verified mapping on the existing CRM branches table.
// Never infer a branch from a similar name or fall back to another branch.
export function showBranchesForProfile(branches, profile) {
 if (profile.role === 'admin') return branches;
 if (profile.role === 'pt') return branches.filter(b => b.id === profile.branch_id);
 if (profile.role === 'manager') {
  const ids = [profile.branch_id, ...(profile.extra_branch_ids || [])].filter(Boolean);
  return branches.filter(b => ids.includes(b.id));
 }
 return [];
}

export function findShowBranchByKiotId(branches, kiotId) {
 const id = String(kiotId || '').trim();
 if (!id) return null;
 const matches = branches.filter(b => b.kiot_branch_id && String(b.kiot_branch_id) === id);
 return matches.length === 1 && matches[0].kiot_branch_name ? matches[0] : null;
}

export function selectShowKiotBranch(form, kiotId, branches, profile) {
 const branch = findShowBranchByKiotId(showBranchesForProfile(branches, profile), kiotId);
 if (!branch) throw new Error('Cơ sở Kiot chưa được mapping hoặc không thuộc quyền của anh/chị. Vui lòng chọn lại cơ sở; không tự chuyển sang cơ sở khác.');
 return {...form, branch_id: branch.id, kiot_branch_id: String(branch.kiot_branch_id), branch_name: branch.kiot_branch_name};
}

export function validatedShowBranch(form, branches, profile) {
 const selected = selectShowKiotBranch(form, form.kiot_branch_id, branches, profile);
 if (String(form.branch_id || '') !== String(selected.branch_id)) {
  throw new Error('UUID cơ sở CRM không khớp cơ sở Kiot. Vui lòng chọn lại cơ sở Kiot đúng với Show trước khi lưu hoặc hoàn thành.');
 }
 return {branch_id: selected.branch_id, kiot_branch_id: selected.kiot_branch_id, branch_name: selected.branch_name};
}

export function changeShowPt(form, pt) {
 // PT ownership is independent of the explicitly selected Show branch.
 return {...form, pt_id: pt.id, kiot_employee_id: pt.kiot_employee_id || ''};
}
