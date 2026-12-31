import { Turma } from '../types/avaliacao';

/** Limite cadastrado da turma; sem limite, não promete vaga. */
export const capacidadeDaTurma = (turma: Turma): number | null => {
  const valor = Number(
    (turma as any).capacidade ?? turma.numeroMaximoAlunos ?? turma.limiteVagas ?? 0,
  );
  return Number.isFinite(valor) && valor > 0 ? valor : null;
};

export const textoVagas = (ocupadas: number, capacidade: number | null): string => {
  if (!capacidade) return `${ocupadas} estudante(s)`;
  const vagas = Math.max(0, capacidade - ocupadas);
  return `${ocupadas}/${capacidade} estudantes · ${vagas} vaga(s)`;
};
