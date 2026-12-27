-- Liga perfil_usuario.professor_id ao professor legado do servidor.
-- Sem isso, login novo por CPF nao encontra professores.id_login no SIDEGE.
update public.perfil_usuario pu
set professor_id = s.professor_legado_id
from public.perfil p, public.usuarios_acesso ua, public.servidores s
where p.id = pu.perfil_id and p.portal = 'sided'
  and ua.user_id = pu.user_id and ua.escola_id = pu.escola_id
  and s.id = ua.servidor_id
  and pu.professor_id is null and s.professor_legado_id is not null;
