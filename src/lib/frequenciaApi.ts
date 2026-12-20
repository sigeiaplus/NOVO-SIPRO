// frequenciaApi.ts — Etapa 6 (SIREDE+): mesma fórmula do SIDED.
// Só aulas lecionadas com chamada válida; ausência não é falta; mínimo
// configurável por rede/ano, sem valor padrão. Reclassificação é decisão
// administrativa separada, sem alterar chamadas/faltas originais.
export interface Frequencia { total:number; presencas:number; faltas:number;
  percentual:number|null; minimo:number|null; situacao:'regular'|'abaixo_do_minimo'|'sem_dados'|'sem_configuracao';
  pendencias:{duplicadas:number; invalidas:number; aulasSemChamada:number}; }
export function calcularFrequencia(params:{chamadas:{aulaId:string;alunoId:string;presente:boolean|null}[];
  aulasLecionadas:string[]; minimo:number|null}):Frequencia{
  const minimo=params.minimo;
  const lecionadas=new Set(params.aulasLecionadas.map(String));
  const vistos=new Set<string>(); let presencas=0,faltas=0,duplicadas=0,invalidas=0;
  for(const c of params.chamadas){
    if(!lecionadas.has(String(c.aulaId))){invalidas++;continue;}
    const k=c.aulaId+'|'+c.alunoId;
    if(vistos.has(k)){duplicadas++;continue;}
    vistos.add(k);
    if(c.presente===true)presencas++; else if(c.presente===false)faltas++; else invalidas++;
  }
  const total=presencas+faltas;
  const percentual=total?Number((presencas/total*100).toFixed(2)):null;
  return {total,presencas,faltas,percentual,minimo,
    situacao:minimo===null||!Number.isFinite(minimo)?'sem_configuracao':percentual===null?'sem_dados':(percentual>=minimo?'regular':'abaixo_do_minimo'),
    pendencias:{duplicadas,invalidas,
      aulasSemChamada:[...lecionadas].filter(a=>![...vistos].some(k=>k.startsWith(a+'|'))).length}};
}
