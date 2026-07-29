export interface DeclaracaoTransporteEscolar {
  id: string;
  escolaId: string;
  respondido: boolean;
  dataResposta?: string;

  // 1. A escola possui transporte?
  possuiTransporte: 'Sim' | 'Não';

  // 2. Órgão responsável pelo transporte
  orgaoResponsavel: 'Município' | 'Estado' | 'Outro' | string;
  orgaoResponsavelOutro?: string;

  // 3. Bairros atendidos e município
  bairrosEMunicipioAtendidos: string;

  // 4. Número de rotas aproximadamente
  numeroRotasAproximado: number;

  // 5. Contrato ativo entre órgão e escola
  possuiContratoAtivo: 'Sim' | 'Não';
  detalhesContrato?: string;

  // 6. Raio aproximado de atendimento (em km)
  raioAtendimentoKm: number;

  // 7. É pago algum valor entre escola e órgão?
  pagoValorEscolaOrgao: 'Sim' | 'Não';
  detalhesValorOrgao?: string;

  // 8. A escola controla quem usa o transporte? Como?
  controlaQuemUsa: 'Sim' | 'Não';
  comoFazControle?: string;

  // 9. O uso do transporte é de acordo com endereço/bairro? Quem pode utilizar?
  usoDeAcordoComEndereco: 'Sim' | 'Não';
  quemPodeUtilizar?: string;

  // 10. Existe documento ou autorização para usar?
  existeDocumentoAutorizacao: 'Sim' | 'Não';
  detalhesAutorizacao?: string;

  // 11. Uma rota pode atender em mais de um bairro?
  rotaAtendeMaisDeUmBairro: 'Sim' | 'Não';

  // 12. Um veículo pode possuir mais de uma rota?
  veiculoPossuiMaisDeUmaRota: 'Sim' | 'Não';

  // 13. Existe aluno residente em bairro atendido que não utiliza o serviço?
  existeAlunoResidenteNaoUtiliza: 'Sim' | 'Não';

  // 14. Há um valor pago para a escola para utilizar o transporte (pais/responsáveis pagam algo)?
  paisPagamValor: 'Sim' | 'Não';
  detalhesPagamentoPais?: string;

  observacoesAdicionais?: string;
  atualizadoEm?: string;
}

export interface BairroTransporte {
  id: string;
  escolaId: string;
  nome: string;
  municipio: string;
  uf?: string;
  possuiTransporte: boolean;
  rotasVinculadasIds?: string[];
  lat?: number;
  lng?: number;
  pontoReferencia?: string;
}

export interface VeiculoTransporte {
  id: string;
  escolaId: string;
  nomeVeiculo?: string; // Ex: "Ônibus 01 - Amarelinho da Serra"
  tipo: 'Ônibus' | 'Micro-ônibus' | 'Van' | 'Kombi' | 'Aquaviário' | 'Outro' | string;
  placa: string;
  cor?: string;
  marca?: string;
  modelo?: string;
  ano?: number;
  capacidadeSentados: number;
  capacidadeEmPe: number;
  capacidadeTotal: number; // Sentados + Em Pé
  status: 'Ativo' | 'Inativo';
  motoristaNome?: string;
  motoristaContato?: string;
  orgaoResponsavel: 'Prefeitura Municipal' | 'Estado' | 'Terceirizado' | 'Outro' | string;
}

export interface RotaTransporte {
  id: string;
  escolaId: string;
  codigo: string;
  nome: string;
  sentido: 'Ida' | 'Volta' | 'Ida e Volta';
  status: 'Ativa' | 'Inativa';
  veiculoId?: string;
  veiculo?: VeiculoTransporte;

  // Bairros específicos por sentido
  bairrosIdaIds?: string[];
  bairrosIdaNomes?: string[];
  bairrosVoltaIds?: string[];
  bairrosVoltaNomes?: string[];

  bairrosIds: string[];
  bairrosNomes?: string[];

  // Horários de Início
  horarioIdaTurno?: 'Manhã' | 'Tarde' | 'Noite' | 'Outro';
  horarioIdaInicio?: string;
  horarioVoltaTurno?: 'Manhã' | 'Tarde' | 'Noite' | 'Outro';
  horarioVoltaInicio?: string;

  observacoes?: string;
}

