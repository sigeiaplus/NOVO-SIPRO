-- Cadastro Escolar: prazo configurável por escola/ano letivo
-- (Henrique, 2027-01-02: "para ele funcionar, tem que colocar prazo
-- dentro da tela").
--
-- O prazo mora em tabela própria, separado do link: gerar link novo
-- ou desativar o link não apaga o prazo, e a secretaria configura o
-- prazo mesmo antes de gerar o link. Sem linha (ou datas vazias) =
-- prazo não configurado: o link público mostra o aviso e não aceita
-- solicitação, sem inventar data. Tabela fechada (RLS sem policy,
-- sem acesso direto do navegador); só a Edge Function
-- admin-cadastro-escolar lê/grava, conferindo sessão/papel/escola
-- ao salvar e o token do link nas ações públicas. Nada existente é
-- apagado ou alterado. Reverso em
-- reverso_20270102_cadastro_escolar_prazo.sql (não executado).

begin;

create table if not exists public.cadastro_escolar_config (
  escola_id uuid not null references public.escolas(id) on delete restrict,
  ano_letivo integer not null check (ano_letivo between 2000 and 2100),
  prazo_inicio date,
  prazo_fim date,
  atualizado_por_auth_uid uuid,
  atualizado_por_nome text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (escola_id, ano_letivo),
  check (
    (prazo_inicio is null and prazo_fim is null)
    or (prazo_inicio is not null and prazo_fim is not null
        and prazo_fim >= prazo_inicio)
  )
);
alter table public.cadastro_escolar_config enable row level security;
revoke all on public.cadastro_escolar_config from anon, authenticated;

commit;
