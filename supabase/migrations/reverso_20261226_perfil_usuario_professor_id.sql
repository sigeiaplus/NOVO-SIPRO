-- Reverso manual: limpa apenas professor_id igual ao legado do servidor.
update public.perfil_usuario pu
set professor_id = null
from public.perfil p, public.usuarios_acesso ua, public.servidores s
where p.id = pu.perfil_id and p.portal = 'sided'
  and ua.user_id = pu.user_id and ua.escola_id = pu.escola_id
  and s.id = ua.servidor_id
  and pu.professor_id = s.professor_legado_id;
