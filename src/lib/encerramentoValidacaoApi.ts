// encerramentoValidacaoApi.ts — Etapa 7 (SIREDE+): pendências que bloqueiam
// o encerramento anual. Não inventa regra pedagógica: abaixo da média sem
// recuperação prevista permanece pendência de decisão. Confirmação explícita
// e duplicidade são verificadas antes de gravar; histórico preservado.
export interface PendenciaEncerramento { tipo:string; detalhe:string;
  turmaId?:string; disciplinaId?:string; alunoId?:string; }
export function validarEncerramento(params:{
  aulasPendentes?:number; notasPendentes?:number; naoConsolidados?:number;
  divergencias?:number; recuperacoesPendentes?:number; frequenciaNaoApurada?:number;
  reclassificacoesPendentes?:number; resultadosIndefinidos?:number;
  jaEncerrado?:boolean; confirmado?:boolean;
}):{podeEncerrar:boolean; pendencias:PendenciaEncerramento[]}{
  const pendencias:PendenciaEncerramento[]=[];
  const add=(n:number|undefined,tipo:string,detalhe:string)=>{
    if(n&&n>0)pendencias.push({tipo,detalhe:`${detalhe}: ${n}`});};
  add(params.aulasPendentes,'aulas','Aulas previstas não lecionadas');
  add(params.notasPendentes,'notas','Notas obrigatórias não registradas');
  add(params.naoConsolidados,'consolidacao','Notas oficiais não consolidadas');
  add(params.divergencias,'divergencia','Divergências entre fontes');
  add(params.recuperacoesPendentes,'recuperacao','Recuperações pendentes ou sem nota válida');
  add(params.frequenciaNaoApurada,'frequencia','Frequência ainda não apurada');
  add(params.reclassificacoesPendentes,'reclassificacao','Reclassificações pendentes');
  add(params.resultadosIndefinidos,'resultado','Resultados D não definidos (inclui decisão pedagógica pendente)');
  if(params.jaEncerrado)pendencias.push({tipo:'duplicidade',detalhe:'Ano já encerrado para este vínculo'});
  if(!params.confirmado)pendencias.push({tipo:'confirmacao',detalhe:'Confirmação explícita obrigatória'});
  return {podeEncerrar:pendencias.length===0,pendencias};
}
