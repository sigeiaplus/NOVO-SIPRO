export interface BairroTransporte {
  id: string;
  escolaId: string;
  nome: string;
  municipio: string;
  uf?: string;
  possuiTransporte: boolean;
  rotasVinculadasIds?: string[];
}

export interface VeiculoTransporte {
  id: string;
  escolaId: string;
  tipo: 'Ônibus' | 'Micro-ônibus' | 'Van' | 'Kombi' | 'Aquaviário' | 'Outro' | string;
  placa: string;
  cor?: string;
  marca?: string;
  modelo?: string;
  ano?: number;
  capacidade: number;
  orgaoResponsavel: 'Prefeitura Municipal' | 'Estado' | 'Terceirizado' | string;
}

export interface RotaTransporte {
  id: string;
  escolaId: string;
  codigo: string;
  nome: string;
  sentido: 'Ida' | 'Volta' | 'Ida e Volta';
  status: 'Ativa' | 'Inativa';
  veiculo: VeiculoTransporte;
  bairrosIds: string[];
  bairrosNomes?: string[];
  observacoes?: string;
}
