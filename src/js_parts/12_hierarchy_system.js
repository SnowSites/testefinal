let currentHierarchyOrgId = '';
let currentHierarchyOrgMap = {};
let currentHierarchyUsersMap = {};
let currentHierarchyRowsCache = [];
let currentHierarchyFocusRoleId = '';

const defaultHierarchyTemplates = {
  aguias_mc: [
    { titulo: 'Presidente', nome: 'Lidera a organização e define as decisões finais.', ordem: 1, canCompleteMeta: true },
    { titulo: 'Vice-presidente', nome: 'Apoia a liderança e coordena a operação do dia a dia.', ordem: 2, canCompleteMeta: true },
    { titulo: 'Gerente geral', nome: 'Organiza os membros e acompanha as metas.', ordem: 3, canCompleteMeta: true },
    { titulo: 'Capitão de rota', nome: 'Coordena ações externas e suporte tático.', ordem: 4, canCompleteMeta: false },
    { titulo: 'Membros', nome: 'Base ativa da organização.', ordem: 5, canCompleteMeta: false }
  ]
};

const hierarchyCanEdit = (orgId = null) => canManageOwnOrganization(currentUserData, orgId) && userCan('manageHierarchy');
const hierarchyCanCreateOwnOrg = () => isManagerUser(currentUserData) && !getUserOrganizationId(currentUserData);

const getOrgVisual = (orgId, orgData = null) => {
  const data = orgData || currentHierarchyOrgMap[orgId] || {};
  return {
    id: normalizeOrganizationId(orgId),
    nome: String(data?.nome || data?.organizacaoNome || orgId || '').trim() || 'Organização',
    fotoUrl: String(data?.fotoUrl || data?.logoUrl || '').trim(),
    cor: String(data?.cor || data?.accent || '').trim()
  };
};

const buildHierarchyOrgOptions = async () => {
  const orgSnap = await get(ref(db, 'organizacoes')).catch(() => ({ exists: () => false }));
  const orgMap = orgSnap.exists() ? (orgSnap.val() || {}) : {};
  const ownOrg = getUserOrganizationId(currentUserData);
  if (ownOrg && !orgMap[ownOrg]) {
    orgMap[ownOrg] = { nome: getOrganizationLabel(currentUserData, ownOrg) };
  }
  let orgs = Object.entries(orgMap).map(([id, data]) => ({
    id: normalizeOrganizationId(id || data?.nome || ''),
    nome: String(data?.nome || data?.organizacaoNome || id).trim() || id,
    fotoUrl: String(data?.fotoUrl || data?.logoUrl || '').trim(),
    cor: String(data?.cor || data?.accent || '').trim()
  })).filter(item => item.id);
  if (isManagerUser(currentUserData) && !isAdminUser(currentUserData)) {
    orgs = orgs.filter(item => item.id === ownOrg);
  }
  orgs.sort((a,b) => (a.nome || '').localeCompare(b.nome || '', 'pt-BR'));
  currentHierarchyOrgMap = Object.fromEntries(orgs.map(org => [org.id, org]));
  return orgs;
};

const renderHierarchyOrgCards = (orgs = []) => {
  if (!els.hierarchyOrgCards) return;
  els.hierarchyOrgCards.innerHTML = '';
  if (!orgs.length) return;
  const cards = buildOrganizationQuickCards(orgs, currentHierarchyOrgId, (picked) => {
    currentHierarchyOrgId = normalizeOrganizationId(picked);
    if (els.hierarchyOrgSelect) els.hierarchyOrgSelect.value = currentHierarchyOrgId;
    loadHierarchyView();
  });
  els.hierarchyOrgCards.appendChild(cards);
};

const getDefaultHierarchyRows = (orgId) => {
  const template = defaultHierarchyTemplates[normalizeOrganizationId(orgId)] || [
    { titulo: 'Líder da organização', nome: 'Responsável principal pela organização.', ordem: 1, canCompleteMeta: true },
    { titulo: 'Gerente', nome: 'Apoia a liderança e acompanha o andamento dos membros.', ordem: 2, canCompleteMeta: true },
    { titulo: 'Supervisão', nome: 'Coordena equipes e verifica as entregas.', ordem: 3, canCompleteMeta: false },
    { titulo: 'Membros', nome: 'Base operacional da organização.', ordem: 4, canCompleteMeta: false }
  ];
  return template.map((item, index) => ({ id: `row_${Date.now()}_${index}`, ...item }));
};

const getHierarchyMembersForOrg = (orgId) => Object.entries(currentHierarchyUsersMap || {}).map(([uid, data]) => ({ uid, ...(data || {}) }))
  .filter(member => getUserOrganizationId(member) === normalizeOrganizationId(orgId));

const getUnassignedUsersForOrg = (orgId) => Object.entries(currentHierarchyUsersMap || {}).map(([uid, data]) => ({ uid, ...(data || {}) }))
  .filter(member => {
    const memberOrg = getUserOrganizationId(member);
    if (memberOrg) return false;
    if (isAdminUser(member)) return false;
    return true;
  });

const getRolePermissionBadge = (row) => row?.canCompleteMeta
  ? '<span class="hierarchy-permission-badge can-complete">Pode concluir meta</span>'
  : '<span class="hierarchy-permission-badge">Conclusão restrita à liderança</span>';

const getHierarchyMemberCard = (member, canEdit, rowId) => {
  const showSystemTag = canEdit ? `<span class="admin-role-badge is-${displayUserTag(member.tag)}">${capitalizeText(displayUserTag(member.tag))}</span>` : '';
  return `
  <div class="hierarchy-member-card" data-user-card="${member.uid}">
    <div class="hierarchy-member-top">
      <strong>${member.gameName || member.displayName || 'Usuário'}</strong>
      ${canEdit ? `<span class="admin-role-badge is-${displayUserTag(member.tag)}">${publicRoleLabel(member.tag, member.role)}</span>` : ''}
    </div>
    <div class="hierarchy-member-meta">${member.displayName ? `Login: ${member.displayName}` : 'Sem nome de login'}</div>
    <div class="hierarchy-member-meta">ID jogo: ${member.gameId || '—'} • Número: ${member.gameNumber || '—'}</div>
    ${member.responsabilidade ? `<div class="hierarchy-member-responsibility">Responsabilidade: ${member.responsabilidade}</div>` : `<div class="hierarchy-member-responsibility is-empty">Sem responsabilidade definida</div>`}
    ${canEdit ? `<div class="hierarchy-member-actions"><button type="button" class="muted action-btn hierarchy-unassign-btn" data-user-id="${member.uid}" data-role-id="${rowId}">Remover</button></div>` : ''}
  </div>`;
};

const getHierarchyCandidateCard = (member, rowId) => `
  <article class="hierarchy-candidate-card" data-user-card="${member.uid}">
    <div class="hierarchy-candidate-top">
      <strong>${member.gameName || member.displayName || 'Usuário'}</strong>
      <span class="admin-role-badge is-${displayUserTag(member.tag)}">${capitalizeText(displayUserTag(member.tag))}</span>
    </div>
    <div class="hierarchy-candidate-meta">Login: ${member.displayName || '—'}</div>
    <div class="hierarchy-candidate-meta">ID jogo: ${member.gameId || '—'} • Número: ${member.gameNumber || '—'}</div>
    ${member.responsabilidade ? `<div class="hierarchy-candidate-responsibility">Responsabilidade: ${member.responsabilidade}</div>` : `<div class="hierarchy-candidate-responsibility is-empty">Sem responsabilidade definida</div>`}
    <div class="hierarchy-candidate-actions">
      <button type="button" class="primary action-btn hierarchy-assign-btn" data-role-id="${rowId}" data-user-id="${member.uid}">Adicionar ao cargo</button>
    </div>
  </article>`;

const getHierarchyAssignmentStudio = (members, selectedRole, canEdit) => {
  if (!canEdit || !selectedRole) return '';
  return `
    <section class="hierarchy-assignment-studio">
      <div class="hierarchy-assignment-copy">
        <span class="hierarchy-role-section-title">Estúdio de atribuição</span>
        <h4>${selectedRole.titulo || 'Cargo sem nome'}</h4>
        <p>${selectedRole.nome || 'Escolha abaixo quem vai ocupar este cargo. Somente usuários livres aparecem aqui.'}</p>
      </div>
      <div class="hierarchy-candidate-grid studio-grid">
        ${members.length ? members.map(member => getHierarchyCandidateCard(member, selectedRole.id)).join('') : '<div class="hierarchy-candidate-empty">Nenhum usuário livre no sistema para ser adicionado agora.</div>'}
      </div>
    </section>`;
};

const renderHierarchyRows = (rows = [], canEdit = false, members = [], availableUsers = [], orgData = null) => {
  if (!els.hierarchyList) return;
  currentHierarchyRowsCache = [...rows].sort((a,b) => (Number(a.ordem || 0) - Number(b.ordem || 0)));
  const bannerVisual = getOrgVisual(currentHierarchyOrgId, orgData);
  const totalMembers = members.length;
  const roleCount = currentHierarchyRowsCache.length;
  const rolesWithMeta = currentHierarchyRowsCache.filter(row => !!row.canCompleteMeta).length;
  const focusRole = currentHierarchyRowsCache.find(row => String(row.id) === String(currentHierarchyFocusRoleId)) || currentHierarchyRowsCache[0] || null;
  if (focusRole) currentHierarchyFocusRoleId = focusRole.id;

  const banner = currentHierarchyOrgId ? `
    <section class="hierarchy-org-banner hierarchy-org-banner--premium" style="${bannerVisual.cor ? `--hier-org-color:${bannerVisual.cor};` : ''}">
      <div class="hierarchy-org-banner-media">${bannerVisual.fotoUrl ? `<img src="${bannerVisual.fotoUrl}" alt="${bannerVisual.nome}">` : `<div class="hierarchy-org-fallback">${bannerVisual.nome.slice(0,2).toUpperCase()}</div>`}</div>
      <div class="hierarchy-org-copy">
        <div class="hierarchy-org-kicker">Organograma oficial</div>
        <h3>${bannerVisual.nome}</h3>
        <p>${canEdit ? 'Monte a estrutura visual da organização, escolha os cargos e distribua os membros sem poluição na tela.' : 'Visualização oficial da organização para todos os membros.'}</p>
        <div class="hierarchy-stat-strip">
          <div class="hierarchy-stat-pill"><strong>${roleCount}</strong><span>Cargos</span></div>
          <div class="hierarchy-stat-pill"><strong>${totalMembers}</strong><span>Membros</span></div>
          <div class="hierarchy-stat-pill"><strong>${rolesWithMeta}</strong><span>Cargos que concluem meta</span></div>
        </div>
      </div>
    </section>` : '';

  const hierarchyHtml = currentHierarchyRowsCache.length ? `
    <div class="hierarchy-board">
      ${currentHierarchyRowsCache.map((row, idx) => {
        const rowId = row.id || `row_${idx}`;
        const relatedMembers = members.filter(member => String(member.hierarchyRoleId || '') === String(rowId) && (canEdit || displayUserTag(member.tag) !== 'admin'));
        const titleValue = String(row.titulo || '').replace(/"/g,'&quot;');
        const noteValue = String(row.nome || '').replace(/"/g,'&quot;');
        const isFocused = String(currentHierarchyFocusRoleId || '') === String(rowId);
        return `
        <article class="hierarchy-row hierarchy-role-card ${canEdit ? 'is-editable' : ''} ${isFocused ? 'is-focused' : ''}" data-hierarchy-id="${rowId}" ${canEdit ? 'draggable="true"' : ''}>
          <div class="hierarchy-order">${idx + 1}</div>
          <div class="hierarchy-card-shell">
            <div class="hierarchy-card-head">
              <div class="hierarchy-role-copy">
                ${canEdit ? `
                  <div class="hierarchy-role-topline">
                    <span class="hierarchy-micro-label">Cargo ${idx + 1}</span>
                    ${getRolePermissionBadge(row)}
                  </div>
                  <div class="hierarchy-edit-grid modern premium">
                    <div class="admin-inline-field wide premium-field">
                      <span class="admin-inline-label">Nome do cargo</span>
                      <input class="hierarchy-input" data-hierarchy-field="titulo" value="${titleValue}" placeholder="Ex: Diretor operacional">
                    </div>
                    <div class="admin-inline-field wide premium-field">
                      <span class="admin-inline-label">Função desse cargo</span>
                      <input class="hierarchy-input" data-hierarchy-field="nome" value="${noteValue}" placeholder="Ex: organiza, acompanha e valida a equipe">
                    </div>
                    <div class="admin-inline-field compact premium-field">
                      <span class="admin-inline-label">Conclui metas?</span>
                      <label class="hierarchy-switch"><input type="checkbox" data-hierarchy-field="canCompleteMeta" ${row.canCompleteMeta ? 'checked' : ''}><span>Permitir</span></label>
                    </div>
                  </div>` : `
                  <div class="hierarchy-role-topline">
                    <span class="hierarchy-micro-label">Cargo ${idx + 1}</span>
                    ${getRolePermissionBadge(row)}
                  </div>
                  <div class="hierarchy-role-title-line">
                    <h4>${titleValue || 'Cargo sem nome'}</h4>
                  </div>
                  <p>${noteValue || 'Sem descrição adicional para este cargo.'}</p>`}
              </div>
              ${canEdit ? `<div class="hierarchy-row-actions modern-actions"><button type="button" class="muted action-btn hierarchy-focus-btn" data-hierarchy-focus="${rowId}">${isFocused ? 'Selecionado' : 'Adicionar pessoas'}</button><button type="button" class="danger action-btn" data-hierarchy-remove="${rowId}">Remover</button></div>` : ''}
            </div>
            <div class="hierarchy-role-block hierarchy-role-block--members">
              <div class="hierarchy-role-section-title">Pessoas nesse cargo</div>
              <div class="hierarchy-member-list">
                ${relatedMembers.length ? relatedMembers.map(member => getHierarchyMemberCard(member, canEdit, rowId)).join('') : '<div class="hierarchy-candidate-empty">Nenhum usuário atribuído a este cargo ainda.</div>'}
              </div>
            </div>
          </div>
        </article>`;
      }).join('')}
    </div>
    ${getHierarchyAssignmentStudio(availableUsers, focusRole, canEdit)}` : '<div class="empty-state">Nenhum cargo cadastrado nessa organização ainda.</div>';
  els.hierarchyList.innerHTML = banner + hierarchyHtml;
  els.hierarchyList.querySelectorAll('[data-hierarchy-remove]').forEach(btn => {
    btn.onclick = () => {
      const row = btn.closest('.hierarchy-row');
      if (!row) return;
      const removedId = row.dataset.hierarchyId || '';
      row.remove();
      if (String(currentHierarchyFocusRoleId) === String(removedId)) {
        const nextRow = els.hierarchyList.querySelector('.hierarchy-row');
        currentHierarchyFocusRoleId = nextRow?.dataset.hierarchyId || '';
      }
      renderHierarchyRows(collectHierarchyRows(), canEdit, members, availableUsers, orgData);
    };
  });
  els.hierarchyList.querySelectorAll('.hierarchy-focus-btn').forEach(btn => {
    btn.onclick = () => {
      currentHierarchyFocusRoleId = btn.dataset.hierarchyFocus || '';
      renderHierarchyRows(collectHierarchyRows(), canEdit, members, availableUsers, orgData);
    };
  });
  els.hierarchyList.querySelectorAll('.hierarchy-assign-btn').forEach(btn => {
    btn.onclick = async () => {
      const roleId = btn.dataset.roleId;
      const uid = btn.dataset.userId;
      if (!uid) return showToast('Selecione um usuário para aplicar o cargo.', 'error');
      await assignUserToHierarchyRole(uid, roleId);
    };
  });
  els.hierarchyList.querySelectorAll('.hierarchy-unassign-btn').forEach(btn => {
    btn.onclick = async () => {
      await assignUserToHierarchyRole(btn.dataset.userId, null);
    };
  });
  if (canEdit) enableHierarchyDragAndDrop();
};

const enableHierarchyDragAndDrop = () => {
  const rows = [...(els.hierarchyList?.querySelectorAll('.hierarchy-row') || [])];
  let dragging = null;
  rows.forEach(row => {
    row.addEventListener('dragstart', () => {
      dragging = row;
      row.classList.add('is-dragging');
    });
    row.addEventListener('dragend', () => {
      row.classList.remove('is-dragging');
      dragging = null;
      [...(els.hierarchyList?.querySelectorAll('.hierarchy-row') || [])].forEach((item, idx) => {
        const ord = item.querySelector('[data-hierarchy-field="ordem"]');
        if (ord) ord.value = String(idx + 1);
        const pill = item.querySelector('.hierarchy-order');
        if (pill) pill.textContent = String(idx + 1);
      });
    });
    row.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (!dragging || dragging === row) return;
      const rect = row.getBoundingClientRect();
      const insertAfter = (e.clientY - rect.top) > (rect.height / 2);
      if (insertAfter) row.after(dragging); else row.before(dragging);
    });
  });
};

const collectHierarchyRows = () => {
  return [...(els.hierarchyList?.querySelectorAll('.hierarchy-row') || [])].map((row, idx) => ({
    id: row.dataset.hierarchyId || `row_${idx + 1}`,
    titulo: row.querySelector('[data-hierarchy-field="titulo"]')?.value?.trim() || '',
    nome: row.querySelector('[data-hierarchy-field="nome"]')?.value?.trim() || '',
    ordem: idx + 1,
    canCompleteMeta: !!row.querySelector('[data-hierarchy-field="canCompleteMeta"]')?.checked
  })).filter(item => item.titulo);
};

const assignUserToHierarchyRole = async (uid, roleId = null) => {
  if (!currentHierarchyOrgId) return showToast('Selecione ou crie uma organização.', 'error');
  if (!hierarchyCanEdit(currentHierarchyOrgId)) return showToast('Você não pode alterar a hierarquia dessa organização.', 'error');
  const rows = collectHierarchyRows();
  const role = rows.find(item => String(item.id) === String(roleId));
  try {
    const patch = role ? {
      hierarchyRoleId: role.id,
      hierarchyRoleTitle: role.titulo,
      organizacaoId: currentHierarchyOrgId,
      organizacaoNome: currentHierarchyOrgMap[currentHierarchyOrgId]?.nome || currentHierarchyOrgId,
      tag: displayUserTag(currentHierarchyUsersMap[uid]?.tag) === 'visitante' ? 'aguias' : currentHierarchyUsersMap[uid]?.tag || 'aguias',
      role: normalizeUserRole(currentHierarchyUsersMap[uid]?.role, displayUserTag(currentHierarchyUsersMap[uid]?.tag) === 'visitante' ? 'aguias' : currentHierarchyUsersMap[uid]?.tag)
    } : {
      hierarchyRoleId: null,
      hierarchyRoleTitle: null,
      organizacaoId: null,
      organizacaoNome: null,
      tag: (isAdminUser(currentHierarchyUsersMap[uid]) || isManagerUser(currentHierarchyUsersMap[uid])) ? currentHierarchyUsersMap[uid]?.tag : 'visitante',
      role: (isAdminUser(currentHierarchyUsersMap[uid]) || isManagerUser(currentHierarchyUsersMap[uid])) ? normalizeUserRole(currentHierarchyUsersMap[uid]?.role, currentHierarchyUsersMap[uid]?.tag) : 'user'
    };
    await update(ref(db, `usuarios/${uid}`), patch);
    await adminLogAction(role ? 'assign_hierarchy_role' : 'remove_from_organization', { targetUid: uid, hierarchyOrg: currentHierarchyOrgId, hierarchyRoleId: role ? role.id : null, hierarchyRoleTitle: role ? role.titulo : null });
    showToast(role ? 'Usuário adicionado à organização e ao cargo.' : 'Usuário removido da organização.', 'success');
    loadHierarchyView();
  } catch (error) {
    showToast(`Erro ao atualizar cargo da hierarquia: ${error.message}`, 'error');
  }
};

const createOwnOrganization = async () => {
  if (!hierarchyCanCreateOwnOrg()) return showToast('Apenas líder ou gerente sem organização podem criar uma organização aqui.', 'error');
  const orgName = String(els.hierarchyCreateOrgName?.value || '').trim();
  const logoUrl = String(els.hierarchyCreateOrgLogo?.value || '').trim();
  if (!orgName) return showToast('Informe o nome da organização.', 'error');
  const orgId = normalizeOrganizationId(orgName);
  if (!orgId) return showToast('Informe um nome válido para a organização.', 'error');
  try {
    setButtonLoading(els.hierarchyCreateOrgBtn, true, 'Criando...');
    await update(ref(db, `organizacoes/${orgId}`), {
      nome: orgName,
      logoUrl: logoUrl || null,
      fotoUrl: logoUrl || null,
      criadoPorUid: currentUser?.uid || null,
      criadoPorNome: currentUserData?.displayName || currentUser?.displayName || 'Líder',
      criadoEm: Date.now()
    });
    const rows = getDefaultHierarchyRows(orgId).reduce((acc, row) => {
      acc[row.id] = { titulo: row.titulo, nome: row.nome || '', ordem: row.ordem, canCompleteMeta: !!row.canCompleteMeta, updatedAt: Date.now(), updatedBy: currentUser?.uid || null };
      return acc;
    }, {});
    await set(ref(db, `organizacaoHierarquia/${orgId}`), rows);
    await update(ref(db, `usuarios/${currentUser.uid}`), { organizacaoId: orgId, organizacaoNome: orgName });
    await adminLogAction('create_organization_from_hierarchy', { hierarchyOrg: orgId, organizationName: orgName });
    showToast('Organização criada com sucesso. Agora você pode montar a estrutura em cards.', 'success');
    if (els.hierarchyCreateOrgName) els.hierarchyCreateOrgName.value = '';
    if (els.hierarchyCreateOrgLogo) els.hierarchyCreateOrgLogo.value = '';
    currentHierarchyOrgId = orgId;
    loadHierarchyView();
  } catch (error) {
    showToast(`Erro ao criar organização: ${error.message}`, 'error');
  } finally {
    setButtonLoading(els.hierarchyCreateOrgBtn, false);
  }
};

const saveHierarchy = async () => {
  if (!currentHierarchyOrgId) return showToast('Selecione ou crie uma organização.', 'error');
  if (!hierarchyCanEdit(currentHierarchyOrgId)) return showToast('Você não pode alterar a hierarquia dessa organização.', 'error');
  const rows = collectHierarchyRows();
  if (!rows.length) return showToast('Adicione pelo menos um cargo.', 'error');
  const payload = rows.reduce((acc, row) => {
    const id = row.id || `row_${Date.now()}`;
    acc[id] = { titulo: row.titulo, nome: row.nome || '', ordem: row.ordem, canCompleteMeta: !!row.canCompleteMeta, updatedAt: Date.now(), updatedBy: currentUser?.uid || null };
    return acc;
  }, {});
  try {
    setButtonLoading(els.hierarchySaveBtn, true, 'Salvando...');
    await set(ref(db, `organizacaoHierarquia/${currentHierarchyOrgId}`), payload);
    const updates = {};
    getHierarchyMembersForOrg(currentHierarchyOrgId).forEach((member) => {
      if (!member.hierarchyRoleId) return;
      const role = rows.find(item => String(item.id) === String(member.hierarchyRoleId));
      updates[`usuarios/${member.uid}/hierarchyRoleTitle`] = role ? role.titulo : null;
    });
    if (Object.keys(updates).length) await update(ref(db), updates);
    await adminLogAction('save_hierarchy', { hierarchyOrg: currentHierarchyOrgId, itemCount: rows.length });
    showToast('Hierarquia salva com sucesso.', 'success');
    loadHierarchyView();
  } catch (error) {
    showToast(`Erro ao salvar hierarquia: ${error.message}`, 'error');
  } finally {
    setButtonLoading(els.hierarchySaveBtn, false);
  }
};

const loadHierarchyView = async () => {
  if (!currentUser) return;
  const orgs = await buildHierarchyOrgOptions();
  const fallbackOrg = getUserOrganizationId(currentUserData) || orgs[0]?.id || '';
  currentHierarchyOrgId = normalizeOrganizationId((els.hierarchyOrgSelect?.value || currentHierarchyOrgId || fallbackOrg));
  if (!currentHierarchyFocusRoleId) currentHierarchyFocusRoleId = ''; 
  if (els.hierarchyCreateOrgWrap) els.hierarchyCreateOrgWrap.style.display = hierarchyCanCreateOwnOrg() ? 'block' : 'none';
  if (els.hierarchyOrgSelect) {
    els.hierarchyOrgSelect.innerHTML = orgs.map(org => `<option value="${org.id}">${org.nome}</option>`).join('') || '<option value="">Sem organização</option>';
    if (currentHierarchyOrgId) els.hierarchyOrgSelect.value = currentHierarchyOrgId;
  }
  renderHierarchyOrgCards(orgs);
  const canEdit = hierarchyCanEdit(currentHierarchyOrgId);
  if (els.hierarchyAddRowBtn) els.hierarchyAddRowBtn.style.display = canEdit ? 'inline-block' : 'none';
  if (els.hierarchySaveBtn) els.hierarchySaveBtn.style.display = canEdit ? 'inline-block' : 'none';
  if (els.hierarchyTitle) els.hierarchyTitle.textContent = currentHierarchyOrgId ? `Estrutura • ${(currentHierarchyOrgMap[currentHierarchyOrgId]?.nome || currentHierarchyOrgId).replace(/_/g, ' ')}` : 'Estrutura da organização';
  if (els.hierarchySubtitle) els.hierarchySubtitle.textContent = canEdit ? 'Crie cargos, atribua membros e defina quais postos podem concluir metas.' : 'Visualização oficial da sua organização em cards.';
  if (!currentHierarchyOrgId) return renderHierarchyRows([], false, [], [], null);
  try {
    setContainerLoading(els.hierarchyList, 'Carregando hierarquia...');
    const [snap, usersSnap] = await Promise.all([
      get(ref(db, `organizacaoHierarquia/${currentHierarchyOrgId}`)),
      get(ref(db, 'usuarios')).catch(() => ({ exists: () => false, val: () => ({}) }))
    ]);
    let rows = snap.exists() ? Object.entries(snap.val() || {}).map(([id, data]) => ({ id, ...(data || {}) })) : [];
    if (!rows.length && canEdit) rows = getDefaultHierarchyRows(currentHierarchyOrgId);
    currentHierarchyUsersMap = usersSnap.exists() ? (usersSnap.val() || {}) : {};
    const members = getHierarchyMembersForOrg(currentHierarchyOrgId);
    const available = canEdit ? getUnassignedUsersForOrg(currentHierarchyOrgId) : [];
    renderHierarchyRows(rows, canEdit, members, available, currentHierarchyOrgMap[currentHierarchyOrgId] || null);
  } catch (error) {
    els.hierarchyList.innerHTML = `<div class="empty-state">Erro ao carregar hierarquia: ${error.message}</div>`;
  }
};

if (els.hierarchyBtn) els.hierarchyBtn.onclick = () => toggleView('hierarchy');
if (els.toggleCalcBtnHierarchy) els.toggleCalcBtnHierarchy.onclick = () => toggleView('main');
if (els.hierarchyRefreshBtn) els.hierarchyRefreshBtn.onclick = () => loadHierarchyView();
if (els.hierarchyOrgSelect) els.hierarchyOrgSelect.onchange = () => { currentHierarchyOrgId = normalizeOrganizationId(els.hierarchyOrgSelect.value); loadHierarchyView(); };
if (els.hierarchyAddRowBtn) els.hierarchyAddRowBtn.onclick = () => {
  const rows = collectHierarchyRows();
  const newId = `row_${Date.now()}`;
  rows.push({ id: newId, titulo: '', nome: '', ordem: rows.length + 1, canCompleteMeta: false });
  currentHierarchyFocusRoleId = newId;
  renderHierarchyRows(rows, true, getHierarchyMembersForOrg(currentHierarchyOrgId), getUnassignedUsersForOrg(currentHierarchyOrgId), currentHierarchyOrgMap[currentHierarchyOrgId] || null);
};
if (els.hierarchySaveBtn) els.hierarchySaveBtn.onclick = () => saveHierarchy();
if (els.hierarchyCreateOrgBtn) els.hierarchyCreateOrgBtn.onclick = () => createOwnOrganization();
