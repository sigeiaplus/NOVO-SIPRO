// Mensagens exibidas ao usuário não devem expor detalhes internos do
// sistema (nomes de tabelas, colunas, consultas ou serviços). Quando uma
// mensagem de erro traz esse tipo de referência, ela é substituída por um
// texto limpo, preservando apenas a ação que falhou quando ela é legível.

const REFERENCIA_TECNICA =
  /(supabase|sided\+?|sidege|postgres|postgrest|\bsql\b|schema|constraint|anon key|banco de dados|\bbanco\b|\btabela\b|\bcoluna\b|relation .* does not exist|could not find|duplicate key|violates|permission denied|invalid input syntax|foreign key|pgrst|42p01|42703|\b[a-z]+(?:_[a-z0-9]+)+\b)/i;

// Erros de comunicação que chegam em inglês da biblioteca/servidor e
// nunca devem aparecer assim para o usuário.
const ERRO_COMUNICACAO =
  /(failed to send a request|failed to fetch|edge function|network ?error|load failed|fetch failed|boot_error|non-2xx status code)/i;

export function limparMensagemTecnica(mensagem: string | null | undefined): string {
  if (!mensagem) return 'Algo deu errado. Tente novamente.';
  const texto = String(mensagem).trim();
  if (ERRO_COMUNICACAO.test(texto)) {
    return 'Não foi possível comunicar com o servidor agora. Tente novamente em instantes.';
  }
  if (!REFERENCIA_TECNICA.test(texto)) return texto;

  const prefixo = texto.split(':')[0].trim();
  if (/^(erro|falha) ao /i.test(prefixo) && !REFERENCIA_TECNICA.test(prefixo)) {
    return `${prefixo}. Tente novamente.`;
  }
  return 'Algo deu errado. Tente novamente.';
}
