// Mensagens exibidas ao usuário não devem expor detalhes internos do
// sistema (nomes de tabelas, colunas, consultas ou serviços). Quando uma
// mensagem de erro traz esse tipo de referência, ela é substituída por um
// texto limpo, preservando apenas a ação que falhou quando ela é legível.

const REFERENCIA_TECNICA =
  /(supabase|sided\+?|sidege|postgres|postgrest|\bsql\b|schema|constraint|anon key|banco de dados|\bbanco\b|\btabela\b|\bcoluna\b|relation .* does not exist|could not find|duplicate key|violates|permission denied|invalid input syntax|foreign key|pgrst|42p01|42703|\b[a-z]+(?:_[a-z0-9]+)+\b)/i;

export function limparMensagemTecnica(mensagem: string | null | undefined): string {
  if (!mensagem) return 'Algo deu errado. Tente novamente.';
  const texto = String(mensagem).trim();
  if (!REFERENCIA_TECNICA.test(texto)) return texto;

  const prefixo = texto.split(':')[0].trim();
  if (/^(erro|falha) ao /i.test(prefixo) && !REFERENCIA_TECNICA.test(prefixo)) {
    return `${prefixo}. Tente novamente.`;
  }
  return 'Algo deu errado. Tente novamente.';
}
