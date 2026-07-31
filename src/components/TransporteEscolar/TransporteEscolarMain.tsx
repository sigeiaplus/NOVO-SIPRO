import React, { useState, useMemo, useEffect } from 'react';
import { School, Student } from '../../types/student';
import {
  BairroTransporte,
  VeiculoTransporte,
  RotaTransporte,
  DeclaracaoTransporteEscolar,
} from '../../types/transporteEscolar';
import {
  fetchTransporteData,
  saveDeclaracaoTransporte,
  saveBairrosTransporteList,
  saveVeiculosTransporteList,
  saveRotasTransporteList,
  deleteBairroTransporteFromSupabase,
  deleteVeiculoTransporteFromSupabase,
  deleteRotaTransporteFromSupabase,
} from '../../lib/supabase';
import { DeclaracaoTransporteModal } from './DeclaracaoTransporteModal';
import {
  Bus,
  MapPin,
  Truck,
  Users,
  Plus,
  Search,
  Filter,
  Edit,
  Trash2,
  Eye,
  CheckCircle2,
  XCircle,
  ArrowRightLeft,
  Navigation,
  ShieldCheck,
  AlertTriangle,
  X,
  Check,
  Building2,
  FileText,
  Clock,
  Compass,
  Database,
  Save,
  HelpCircle,
  RefreshCw,
} from 'lucide-react';

interface TransporteEscolarMainProps {
  activeSchool: School;
  allStudents: Student[];
  onShowToast: (message: string, type?: 'success' | 'info' | 'warning') => void;
}

export const TransporteEscolarMain: React.FC<TransporteEscolarMainProps> = ({
  activeSchool,
  allStudents,
  onShowToast,
}) => {
  // Active Tab: 'rotas' | 'bairros' | 'veiculos'
  const [activeTab, setActiveTab] = useState<'rotas' | 'bairros' | 'veiculos'>('rotas');

  // Async state loaded from Supabase / localStorage
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [declaracao, setDeclaracao] = useState<DeclaracaoTransporteEscolar | null>(null);
  const [bairros, setBairros] = useState<BairroTransporte[]>([]);
  const [veiculos, setVeiculos] = useState<VeiculoTransporte[]>([]);
  const [rotas, setRotas] = useState<RotaTransporte[]>([]);

  // Search & Filter State
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('TODOS');
  const [filterSentido, setFilterSentido] = useState<string>('TODOS');
  const [filterOrgao, setFilterOrgao] = useState<string>('TODOS');

  // Modal States
  const [isDeclaracaoModalOpen, setIsDeclaracaoModalOpen] = useState<boolean>(false);

  const [isRotaModalOpen, setIsRotaModalOpen] = useState<boolean>(false);
  const [editingRota, setEditingRota] = useState<RotaTransporte | null>(null);
  const [viewingRota, setViewingRota] = useState<RotaTransporte | null>(null);

  const [isBairroModalOpen, setIsBairroModalOpen] = useState<boolean>(false);
  const [editingBairro, setEditingBairro] = useState<BairroTransporte | null>(null);

  const [isVeiculoModalOpen, setIsVeiculoModalOpen] = useState<boolean>(false);
  const [editingVeiculo, setEditingVeiculo] = useState<VeiculoTransporte | null>(null);

  // Delete Confirm Modal State
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'rota' | 'bairro' | 'veiculo';
    id: string;
    title: string;
  } | null>(null);

  // Load Data on Mount and when activeSchool changes
  useEffect(() => {
    let isMounted = true;
    setIsLoading(true);

    fetchTransporteData(activeSchool.id).then((data) => {
      if (!isMounted) return;
      setDeclaracao(data.declaracao);
      setBairros(data.bairros);
      setVeiculos(data.veiculos);
      setRotas(data.rotas);
      setIsLoading(false);
    });

    return () => {
      isMounted = false;
    };
  }, [activeSchool.id]);

  // Filter lists by active school
  const currentSchoolBairros = useMemo(() => {
    return bairros.filter((b) => b.escolaId === activeSchool.id || !b.escolaId);
  }, [bairros, activeSchool.id]);

  const currentSchoolVeiculos = useMemo(() => {
    return veiculos.filter((v) => v.escolaId === activeSchool.id || !v.escolaId);
  }, [veiculos, activeSchool.id]);

  const currentSchoolRotas = useMemo(() => {
    return rotas.filter((r) => r.escolaId === activeSchool.id || !r.escolaId);
  }, [rotas, activeSchool.id]);

  // Calculated Stats
  const activeRotasCount = useMemo(() => {
    return currentSchoolRotas.filter((r) => r.status === 'Ativa').length;
  }, [currentSchoolRotas]);

  const totalVeiculosCount = useMemo(() => {
    return currentSchoolVeiculos.length;
  }, [currentSchoolVeiculos]);

  const totalBairrosCount = useMemo(() => {
    return currentSchoolBairros.filter((b) => b.possuiTransporte).length;
  }, [currentSchoolBairros]);

  const studentsWithTransportCount = useMemo(() => {
    return allStudents.filter(
      (s) =>
        s.escolaAtualId === activeSchool.id &&
        s.endereco?.transporteEscolar &&
        s.endereco.transporteEscolar !== 'Não utiliza'
    ).length;
  }, [allStudents, activeSchool.id]);

  // Form State for Rota Modal
  const [rotaForm, setRotaForm] = useState<{
    codigo: string;
    nome: string;
    sentido: 'Ida' | 'Volta' | 'Ida e Volta';
    status: 'Ativa' | 'Inativa';
    veiculoId: string;
    bairrosIdaIds: string[];
    bairrosVoltaIds: string[];
    bairrosIds: string[];
    horarioIdaTurno: 'Manhã' | 'Tarde' | 'Noite' | 'Outro';
    horarioIdaInicio: string;
    horarioVoltaTurno: 'Manhã' | 'Tarde' | 'Noite' | 'Outro';
    horarioVoltaInicio: string;
    observacoes: string;
  }>({
    codigo: '',
    nome: '',
    sentido: 'Ida e Volta',
    status: 'Ativa',
    veiculoId: '',
    bairrosIdaIds: [],
    bairrosVoltaIds: [],
    bairrosIds: [],
    horarioIdaTurno: 'Manhã',
    horarioIdaInicio: '06:30',
    horarioVoltaTurno: 'Manhã',
    horarioVoltaInicio: '12:15',
    observacoes: '',
  });

  // Form State for Veículo Modal
  const [veiculoForm, setVeiculoForm] = useState<{
    nomeVeiculo: string;
    tipo: string;
    placa: string;
    cor: string;
    marca: string;
    modelo: string;
    ano: number;
    capacidadeSentados: number;
    capacidadeEmPe: number;
    status: 'Ativo' | 'Inativo';
    motoristaNome: string;
    motoristaContato: string;
    orgaoResponsavel: string;
  }>({
    nomeVeiculo: '',
    tipo: 'Ônibus',
    placa: '',
    cor: 'Amarelo',
    marca: '',
    modelo: '',
    ano: new Date().getFullYear(),
    capacidadeSentados: 40,
    capacidadeEmPe: 10,
    status: 'Ativo',
    motoristaNome: '',
    motoristaContato: '',
    orgaoResponsavel: 'Prefeitura Municipal',
  });

  // Form State for Bairro Modal
  const [bairroForm, setBairroForm] = useState<{
    nome: string;
    municipio: string;
    uf: string;
    possuiTransporte: boolean;
    pontoReferencia: string;
    lat: number;
    lng: number;
  }>({
    nome: '',
    municipio: activeSchool.city || 'Belo Horizonte',
    uf: 'MG',
    possuiTransporte: true,
    pontoReferencia: '',
    lat: -19.9167,
    lng: -43.9345,
  });

  // Handlers for Declaracao
  const handleSaveDeclaracao = async (updatedDecl: DeclaracaoTransporteEscolar) => {
    setDeclaracao(updatedDecl);
    const res = await saveDeclaracaoTransporte(updatedDecl);
    if (res.success) {
      onShowToast('✅ Declaração de Transporte Escolar salva no Supabase com sucesso!', 'success');
    } else {
      onShowToast(`❌ Erro ao salvar no Supabase: ${res.error}`, 'warning');
    }
  };

  // Open Modals Helpers
  const handleOpenNewRota = () => {
    setEditingRota(null);
    const nextCodeNum = currentSchoolRotas.length + 1;
    setRotaForm({
      codigo: `ROTA-${String(nextCodeNum).padStart(3, '0')}`,
      nome: '',
      sentido: 'Ida e Volta',
      status: 'Ativa',
      veiculoId: currentSchoolVeiculos[0]?.id || '',
      bairrosIdaIds: currentSchoolBairros.filter((b) => b.possuiTransporte).slice(0, 2).map((b) => b.id),
      bairrosVoltaIds: currentSchoolBairros.filter((b) => b.possuiTransporte).slice(0, 2).map((b) => b.id),
      bairrosIds: currentSchoolBairros.filter((b) => b.possuiTransporte).slice(0, 2).map((b) => b.id),
      horarioIdaTurno: 'Manhã',
      horarioIdaInicio: '06:30',
      horarioVoltaTurno: 'Manhã',
      horarioVoltaInicio: '12:15',
      observacoes: '',
    });
    setIsRotaModalOpen(true);
  };

  const handleOpenEditRota = (rota: RotaTransporte) => {
    setEditingRota(rota);
    setRotaForm({
      codigo: rota.codigo,
      nome: rota.nome,
      sentido: rota.sentido,
      status: rota.status,
      veiculoId: rota.veiculoId || rota.veiculo?.id || '',
      bairrosIdaIds: rota.bairrosIdaIds || rota.bairrosIds || [],
      bairrosVoltaIds: rota.bairrosVoltaIds || rota.bairrosIds || [],
      bairrosIds: rota.bairrosIds || [],
      horarioIdaTurno: rota.horarioIdaTurno || 'Manhã',
      horarioIdaInicio: rota.horarioIdaInicio || '06:30',
      horarioVoltaTurno: rota.horarioVoltaTurno || 'Manhã',
      horarioVoltaInicio: rota.horarioVoltaInicio || '12:15',
      observacoes: rota.observacoes || '',
    });
    setIsRotaModalOpen(true);
  };

  const handleOpenNewBairro = () => {
    setEditingBairro(null);
    setBairroForm({
      nome: '',
      municipio: activeSchool.city || 'Belo Horizonte',
      uf: 'MG',
      possuiTransporte: true,
      pontoReferencia: '',
      lat: -19.9167,
      lng: -43.9345,
    });
    setIsBairroModalOpen(true);
  };

  const handleOpenEditBairro = (bairro: BairroTransporte) => {
    setEditingBairro(bairro);
    setBairroForm({
      nome: bairro.nome,
      municipio: bairro.municipio,
      uf: bairro.uf || 'MG',
      possuiTransporte: bairro.possuiTransporte,
      pontoReferencia: bairro.pontoReferencia || '',
      lat: bairro.lat || -19.9167,
      lng: bairro.lng || -43.9345,
    });
    setIsBairroModalOpen(true);
  };

  const handleOpenNewVeiculo = () => {
    setEditingVeiculo(null);
    setVeiculoForm({
      nomeVeiculo: '',
      tipo: 'Ônibus',
      placa: '',
      cor: 'Amarelo',
      marca: '',
      modelo: '',
      ano: new Date().getFullYear(),
      capacidadeSentados: 40,
      capacidadeEmPe: 10,
      status: 'Ativo',
      motoristaNome: '',
      motoristaContato: '',
      orgaoResponsavel: 'Prefeitura Municipal',
    });
    setIsVeiculoModalOpen(true);
  };

  const handleOpenEditVeiculo = (veiculo: VeiculoTransporte) => {
    setEditingVeiculo(veiculo);
    setVeiculoForm({
      nomeVeiculo: veiculo.nomeVeiculo || '',
      tipo: veiculo.tipo,
      placa: veiculo.placa,
      cor: veiculo.cor || 'Amarelo',
      marca: veiculo.marca || '',
      modelo: veiculo.modelo || '',
      ano: veiculo.ano || new Date().getFullYear(),
      capacidadeSentados: veiculo.capacidadeSentados ?? 40,
      capacidadeEmPe: veiculo.capacidadeEmPe ?? 0,
      status: veiculo.status || 'Ativo',
      motoristaNome: veiculo.motoristaNome || '',
      motoristaContato: veiculo.motoristaContato || '',
      orgaoResponsavel: veiculo.orgaoResponsavel || 'Prefeitura Municipal',
    });
    setIsVeiculoModalOpen(true);
  };

  // Submit Handlers with Supabase + LocalStorage Persistence
  const handleSaveRota = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rotaForm.codigo.trim() || !rotaForm.nome.trim()) {
      onShowToast('Preencha o código e o nome da rota.', 'warning');
      return;
    }

    const matchedVeiculo = currentSchoolVeiculos.find((v) => v.id === rotaForm.veiculoId);

    const isIdaActive = rotaForm.sentido === 'Ida' || rotaForm.sentido === 'Ida e Volta';
    const isVoltaActive = rotaForm.sentido === 'Volta' || rotaForm.sentido === 'Ida e Volta';

    const cleanBairrosIdaIds = isIdaActive ? rotaForm.bairrosIdaIds : [];
    const cleanBairrosVoltaIds = isVoltaActive ? rotaForm.bairrosVoltaIds : [];

    // Combine bairros according to sentido
    let finalBairrosIds: string[] = [];
    if (rotaForm.sentido === 'Ida') {
      finalBairrosIds = Array.from(new Set(cleanBairrosIdaIds));
    } else if (rotaForm.sentido === 'Volta') {
      finalBairrosIds = Array.from(new Set(cleanBairrosVoltaIds));
    } else {
      finalBairrosIds = Array.from(
        new Set([...cleanBairrosIdaIds, ...cleanBairrosVoltaIds])
      );
    }

    const getBairroNames = (ids: string[]) =>
      ids
        .map((id) => currentSchoolBairros.find((b) => b.id === id)?.nome)
        .filter(Boolean) as string[];

    const newRota: RotaTransporte = {
      id: editingRota ? editingRota.id : 'rot-' + Date.now(),
      escolaId: activeSchool.id,
      codigo: rotaForm.codigo.trim(),
      nome: rotaForm.nome.trim(),
      sentido: rotaForm.sentido,
      status: rotaForm.status,
      veiculoId: rotaForm.veiculoId,
      veiculo: matchedVeiculo,
      bairrosIdaIds: cleanBairrosIdaIds,
      bairrosIdaNomes: getBairroNames(cleanBairrosIdaIds),
      bairrosVoltaIds: cleanBairrosVoltaIds,
      bairrosVoltaNomes: getBairroNames(cleanBairrosVoltaIds),
      bairrosIds: finalBairrosIds,
      bairrosNomes: getBairroNames(finalBairrosIds),
      horarioIdaTurno: rotaForm.horarioIdaTurno,
      horarioIdaInicio: isIdaActive ? rotaForm.horarioIdaInicio : '',
      horarioVoltaTurno: rotaForm.horarioVoltaTurno,
      horarioVoltaInicio: isVoltaActive ? rotaForm.horarioVoltaInicio : '',
      observacoes: rotaForm.observacoes,
    };

    let updatedList: RotaTransporte[] = [];
    if (editingRota) {
      updatedList = rotas.map((r) => (r.id === editingRota.id ? newRota : r));
    } else {
      updatedList = [newRota, ...rotas];
    }

    setRotas(updatedList);
    const res = await saveRotasTransporteList(activeSchool.id, updatedList);
    setIsRotaModalOpen(false);
    if (res.success) {
      onShowToast(`✅ Rota "${newRota.nome}" salva no Supabase com sucesso!`, 'success');
    } else {
      onShowToast(`❌ Erro Supabase Rota: ${res.error}`, 'warning');
    }
  };

  const handleSaveBairro = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bairroForm.nome.trim()) {
      onShowToast('Digite o nome do bairro.', 'warning');
      return;
    }

    const newBairro: BairroTransporte = {
      id: editingBairro ? editingBairro.id : 'bai-' + Date.now(),
      escolaId: activeSchool.id,
      nome: bairroForm.nome.trim(),
      municipio: bairroForm.municipio.trim() || activeSchool.city || 'Belo Horizonte',
      uf: bairroForm.uf || 'MG',
      possuiTransporte: bairroForm.possuiTransporte,
      pontoReferencia: bairroForm.pontoReferencia,
      lat: bairroForm.lat,
      lng: bairroForm.lng,
      rotasVinculadasIds: editingBairro?.rotasVinculadasIds || [],
    };

    let updatedList: BairroTransporte[] = [];
    if (editingBairro) {
      updatedList = bairros.map((b) => (b.id === editingBairro.id ? newBairro : b));
    } else {
      updatedList = [newBairro, ...bairros];
    }

    setBairros(updatedList);
    const res = await saveBairrosTransporteList(activeSchool.id, updatedList);
    setIsBairroModalOpen(false);
    if (res.success) {
      onShowToast(`✅ Bairro "${newBairro.nome}" salvo no Supabase com sucesso!`, 'success');
    } else {
      onShowToast(`❌ Erro Supabase Bairro: ${res.error}`, 'warning');
    }
  };

  const handleSaveVeiculo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!veiculoForm.placa.trim()) {
      onShowToast('Digite a placa do veículo.', 'warning');
      return;
    }

    const capTotal = Number(veiculoForm.capacidadeSentados || 0) + Number(veiculoForm.capacidadeEmPe || 0);

    const newVeiculo: VeiculoTransporte = {
      id: editingVeiculo ? editingVeiculo.id : 'vei-' + Date.now(),
      escolaId: activeSchool.id,
      nomeVeiculo: veiculoForm.nomeVeiculo.trim(),
      tipo: veiculoForm.tipo,
      placa: veiculoForm.placa.trim().toUpperCase(),
      cor: veiculoForm.cor,
      marca: veiculoForm.marca,
      modelo: veiculoForm.modelo,
      ano: Number(veiculoForm.ano),
      capacidadeSentados: Number(veiculoForm.capacidadeSentados),
      capacidadeEmPe: Number(veiculoForm.capacidadeEmPe),
      capacidadeTotal: capTotal,
      status: veiculoForm.status,
      motoristaNome: veiculoForm.motoristaNome,
      motoristaContato: veiculoForm.motoristaContato,
      orgaoResponsavel: veiculoForm.orgaoResponsavel,
    };

    let updatedList: VeiculoTransporte[] = [];
    if (editingVeiculo) {
      updatedList = veiculos.map((v) => (v.id === editingVeiculo.id ? newVeiculo : v));
    } else {
      updatedList = [newVeiculo, ...veiculos];
    }

    setVeiculos(updatedList);
    const res = await saveVeiculosTransporteList(activeSchool.id, updatedList);
    setIsVeiculoModalOpen(false);
    if (res.success) {
      onShowToast(`✅ Veículo Placa "${newVeiculo.placa}" salvo no Supabase com sucesso!`, 'success');
    } else {
      onShowToast(`❌ Erro Supabase Veículo: ${res.error}`, 'warning');
    }
  };

  // Delete Action Handler
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;

    if (deleteTarget.type === 'rota') {
      const updated = rotas.filter((r) => r.id !== deleteTarget.id);
      setRotas(updated);
      await deleteRotaTransporteFromSupabase(deleteTarget.id);
      await saveRotasTransporteList(activeSchool.id, updated);
      onShowToast('Rota excluída.', 'info');
    } else if (deleteTarget.type === 'bairro') {
      const updated = bairros.filter((b) => b.id !== deleteTarget.id);
      setBairros(updated);
      await deleteBairroTransporteFromSupabase(deleteTarget.id);
      await saveBairrosTransporteList(activeSchool.id, updated);
      onShowToast('Bairro excluído.', 'info');
    } else if (deleteTarget.type === 'veiculo') {
      const updated = veiculos.filter((v) => v.id !== deleteTarget.id);
      setVeiculos(updated);
      await deleteVeiculoTransporteFromSupabase(deleteTarget.id);
      await saveVeiculosTransporteList(activeSchool.id, updated);
      onShowToast('Veículo excluído.', 'info');
    }

    setDeleteTarget(null);
  };

  // Force sync local items to Supabase
  const handleForceSync = async () => {
    setIsLoading(true);
    let errors: string[] = [];
    try {
      if (declaracao) {
        const r1 = await saveDeclaracaoTransporte(declaracao);
        if (!r1.success && r1.error) errors.push(`Declaração: ${r1.error}`);
      }
      if (currentSchoolBairros.length > 0) {
        const r2 = await saveBairrosTransporteList(activeSchool.id, currentSchoolBairros);
        if (!r2.success && r2.error) errors.push(`Bairros: ${r2.error}`);
      }
      if (currentSchoolVeiculos.length > 0) {
        const r3 = await saveVeiculosTransporteList(activeSchool.id, currentSchoolVeiculos);
        if (!r3.success && r3.error) errors.push(`Veículos: ${r3.error}`);
      }
      if (currentSchoolRotas.length > 0) {
        const r4 = await saveRotasTransporteList(activeSchool.id, currentSchoolRotas);
        if (!r4.success && r4.error) errors.push(`Rotas: ${r4.error}`);
      }

      if (errors.length === 0) {
        onShowToast('✅ Todos os registros foram gravados diretamente no banco Supabase!', 'success');
      } else {
        onShowToast(`❌ Erro no Supabase: ${errors.join(' | ')}`, 'warning');
      }
    } catch (e: any) {
      onShowToast(`❌ Erro de conexão: ${e?.message || 'Erro no Supabase'}`, 'warning');
    } finally {
      setIsLoading(false);
    }
  };

  // Filtered Render lists
  const filteredRotas = useMemo(() => {
    return currentSchoolRotas.filter((r) => {
      const matchesSearch =
        r.nome.toLowerCase().includes(searchTerm.toLowerCase()) ||
        r.codigo.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (r.veiculo?.placa && r.veiculo.placa.toLowerCase().includes(searchTerm.toLowerCase()));

      const matchesStatus = filterStatus === 'TODOS' || r.status === filterStatus;
      const matchesSentido = filterSentido === 'TODOS' || r.sentido === filterSentido;
      const matchesOrgao =
        filterOrgao === 'TODOS' || r.veiculo?.orgaoResponsavel === filterOrgao;

      return matchesSearch && matchesStatus && matchesSentido && matchesOrgao;
    });
  }, [currentSchoolRotas, searchTerm, filterStatus, filterSentido, filterOrgao]);

  const filteredBairros = useMemo(() => {
    return currentSchoolBairros.filter((b) => {
      return (
        b.nome.toLowerCase().includes(searchTerm.toLowerCase()) ||
        b.municipio.toLowerCase().includes(searchTerm.toLowerCase())
      );
    });
  }, [currentSchoolBairros, searchTerm]);

  const filteredVeiculos = useMemo(() => {
    return currentSchoolVeiculos.filter((v) => {
      return (
        v.placa.toLowerCase().includes(searchTerm.toLowerCase()) ||
        v.tipo.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (v.motoristaNome && v.motoristaNome.toLowerCase().includes(searchTerm.toLowerCase()))
      );
    });
  }, [currentSchoolVeiculos, searchTerm]);

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-slate-600 space-y-4 bg-white/60 rounded-3xl border border-slate-200/80 shadow-xs my-6 backdrop-blur-xs">
        <div className="relative flex items-center justify-center">
          <div className="w-12 h-12 border-4 border-sky-200 border-t-sky-600 rounded-full animate-spin"></div>
          <RefreshCw className="w-5 h-5 text-sky-600 absolute animate-pulse" />
        </div>
        <div className="text-center space-y-1">
          <p className="text-xs font-black text-slate-800 uppercase tracking-widest">
            Carregando informações...
          </p>
          <p className="text-[11px] font-semibold text-slate-500">
            Aguarde um momento enquanto o sistema processa os dados.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Title Bar */}
      <div className="bg-white p-6 rounded-2xl border border-sky-100 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center space-x-4">
          <div className="p-3 bg-sky-600 text-white rounded-2xl shadow-md shadow-sky-600/20">
            <Bus className="w-8 h-8" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h1 className="text-2xl font-black text-slate-900 tracking-tight">
                Módulo de Transporte Escolar
              </h1>
              <span className="px-2.5 py-0.5 text-[10px] font-extrabold uppercase bg-sky-100 text-sky-800 rounded-full border border-sky-200">
                SIGEA+
              </span>
            </div>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              Gestão de Rotas, Bairros, Veículos e Declaração da Unidade — {activeSchool.name}
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
          {/* Questionário Button */}
          <button
            onClick={() => setIsDeclaracaoModalOpen(true)}
            className={`px-4 py-2.5 rounded-xl text-xs font-black shadow-xs transition-all flex items-center space-x-2 ${
              declaracao?.respondido
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-300 hover:bg-emerald-100'
                : 'bg-amber-50 text-amber-900 border border-amber-300 hover:bg-amber-100 animate-pulse'
            }`}
          >
            <FileText className="w-4 h-4 text-sky-700" />
            <span>
              {declaracao?.respondido ? 'Declaração Respondida' : 'Preencher Declaração Escolar'}
            </span>
            {declaracao?.respondido ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            )}
          </button>

          {/* Sync Button */}
          <button
            onClick={handleForceSync}
            title="Enviar/Sincronizar dados salvos localmente diretamente para o Supabase"
            className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-extrabold border border-slate-300 transition-all flex items-center space-x-2 shadow-2xs"
          >
            <Database className="w-4 h-4 text-sky-600" />
            <span>Sincronizar no Banco</span>
          </button>

          {/* Create Button based on tab */}
          {activeTab === 'rotas' && (
            <button
              onClick={handleOpenNewRota}
              className="px-4 py-2.5 bg-sky-600 text-white hover:bg-sky-700 rounded-xl text-xs font-bold shadow-md shadow-sky-600/20 transition-all flex items-center space-x-2"
            >
              <Plus className="w-4 h-4" />
              <span>Nova Rota</span>
            </button>
          )}

          {activeTab === 'bairros' && (
            <button
              onClick={handleOpenNewBairro}
              className="px-4 py-2.5 bg-sky-600 text-white hover:bg-sky-700 rounded-xl text-xs font-bold shadow-md shadow-sky-600/20 transition-all flex items-center space-x-2"
            >
              <Plus className="w-4 h-4" />
              <span>Novo Bairro</span>
            </button>
          )}

          {activeTab === 'veiculos' && (
            <button
              onClick={handleOpenNewVeiculo}
              className="px-4 py-2.5 bg-sky-600 text-white hover:bg-sky-700 rounded-xl text-xs font-bold shadow-md shadow-sky-600/20 transition-all flex items-center space-x-2"
            >
              <Plus className="w-4 h-4" />
              <span>Novo Veículo</span>
            </button>
          )}
        </div>
      </div>

      {/* Banner de Declaração do Transporte Escolar */}
      {!declaracao?.respondido && (
        <div className="bg-gradient-to-r from-amber-50 via-orange-50 to-sky-50 border border-amber-200 p-4 rounded-2xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-sm">
          <div className="flex items-start space-x-3">
            <div className="p-2.5 bg-amber-500 text-white rounded-xl shadow-md shrink-0">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-sm font-black text-amber-950 flex items-center gap-2">
                Questionário de Declaração de Transporte Escolar Pendente
              </h3>
              <p className="text-xs text-amber-900 mt-0.5">
                Para conformidade com o sistema de gestão SIGEA+, a escola precisa responder
                à declaração única sobre a infraestrutura e órgãos responsáveis pelo transporte.
              </p>
            </div>
          </div>
          <button
            onClick={() => setIsDeclaracaoModalOpen(true)}
            className="px-5 py-2.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-xl shadow-md transition-all shrink-0"
          >
            Preencher Questionário Agora
          </button>
        </div>
      )}

      {/* Stats Grid Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-sky-100 shadow-xs flex items-center space-x-4">
          <div className="p-3 bg-sky-100 text-sky-700 rounded-xl">
            <Navigation className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[10px] font-extrabold uppercase text-slate-500 tracking-wider">
              Rotas Ativas
            </span>
            <div className="text-2xl font-black text-slate-900">{activeRotasCount}</div>
            <span className="text-[11px] text-sky-700 font-semibold">
              de {currentSchoolRotas.length} rotas cadastradas
            </span>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-sky-100 shadow-xs flex items-center space-x-4">
          <div className="p-3 bg-emerald-100 text-emerald-700 rounded-xl">
            <Truck className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[10px] font-extrabold uppercase text-slate-500 tracking-wider">
              Frota de Veículos
            </span>
            <div className="text-2xl font-black text-slate-900">{totalVeiculosCount}</div>
            <span className="text-[11px] text-emerald-700 font-semibold">Veículos vinculados</span>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-sky-100 shadow-xs flex items-center space-x-4">
          <div className="p-3 bg-indigo-100 text-indigo-700 rounded-xl">
            <MapPin className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[10px] font-extrabold uppercase text-slate-500 tracking-wider">
              Bairros Atendidos
            </span>
            <div className="text-2xl font-black text-slate-900">{totalBairrosCount}</div>
            <span className="text-[11px] text-indigo-700 font-semibold">
              Locais cadastrados
            </span>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-sky-100 shadow-xs flex items-center space-x-4">
          <div className="p-3 bg-amber-100 text-amber-700 rounded-xl">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[10px] font-extrabold uppercase text-slate-500 tracking-wider">
              Alunos Atendidos
            </span>
            <div className="text-2xl font-black text-slate-900">{studentsWithTransportCount}</div>
            <span className="text-[11px] text-amber-700 font-semibold">
              Com linha/transporte no cadastro
            </span>
          </div>
        </div>
      </div>

      {/* Tabs Navigation */}
      <div className="bg-white rounded-2xl border border-sky-100 p-2 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center space-x-1.5 w-full sm:w-auto">
          <button
            onClick={() => setActiveTab('rotas')}
            className={`flex-1 sm:flex-none px-5 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center space-x-2 ${
              activeTab === 'rotas'
                ? 'bg-sky-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Navigation className="w-4 h-4" />
            <span>Rotas ({currentSchoolRotas.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('bairros')}
            className={`flex-1 sm:flex-none px-5 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center space-x-2 ${
              activeTab === 'bairros'
                ? 'bg-sky-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <MapPin className="w-4 h-4" />
            <span>Bairros ({currentSchoolBairros.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('veiculos')}
            className={`flex-1 sm:flex-none px-5 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center space-x-2 ${
              activeTab === 'veiculos'
                ? 'bg-sky-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Truck className="w-4 h-4" />
            <span>Veículos ({currentSchoolVeiculos.length})</span>
          </button>
        </div>

        {/* Search Bar */}
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Pesquisar por nome, código, placa..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:ring-2 focus:ring-sky-500 focus:bg-white"
          />
        </div>
      </div>

      {/* TAB CONTENT: ROTAS */}
      {activeTab === 'rotas' && (
        <div className="space-y-4">
          {/* Filters Bar */}
          <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 flex flex-wrap items-center gap-3 text-xs">
            <span className="font-bold text-slate-600 flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5 text-sky-600" />
              Filtros:
            </span>

            <div>
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold"
              >
                <option value="TODOS">Status: Todos</option>
                <option value="Ativa">Status: Ativa</option>
                <option value="Inativa">Status: Inativa</option>
              </select>
            </div>

            <div>
              <select
                value={filterSentido}
                onChange={(e) => setFilterSentido(e.target.value)}
                className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold"
              >
                <option value="TODOS">Sentido: Todos</option>
                <option value="Ida">Ida</option>
                <option value="Volta">Volta</option>
                <option value="Ida e Volta">Ida e Volta</option>
              </select>
            </div>

            <div>
              <select
                value={filterOrgao}
                onChange={(e) => setFilterOrgao(e.target.value)}
                className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold"
              >
                <option value="TODOS">Órgão: Todos</option>
                <option value="Prefeitura Municipal">Prefeitura Municipal</option>
                <option value="Estado">Estado</option>
                <option value="Terceirizado">Terceirizado</option>
              </select>
            </div>

            {(filterStatus !== 'TODOS' || filterSentido !== 'TODOS' || filterOrgao !== 'TODOS') && (
              <button
                onClick={() => {
                  setFilterStatus('TODOS');
                  setFilterSentido('TODOS');
                  setFilterOrgao('TODOS');
                }}
                className="text-xs font-bold text-sky-700 hover:underline"
              >
                Limpar Filtros
              </button>
            )}
          </div>

          {/* Rotas Table */}
          <div className="bg-white rounded-2xl border border-sky-100 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-sky-900/90 text-white font-bold border-b border-sky-950">
                    <th className="py-3.5 px-4">Código</th>
                    <th className="py-3.5 px-4">Nome da Rota</th>
                    <th className="py-3.5 px-4">Sentido & Horários</th>
                    <th className="py-3.5 px-4">Veículo Associado</th>
                    <th className="py-3.5 px-4">Bairros Atendidos</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {filteredRotas.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-slate-400">
                        Nenhuma rota encontrada para os filtros selecionados.
                      </td>
                    </tr>
                  ) : (
                    filteredRotas.map((rota) => (
                      <tr key={rota.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-3.5 px-4 font-mono font-bold text-sky-800">
                          {rota.codigo}
                        </td>
                        <td className="py-3.5 px-4 font-bold text-slate-900">{rota.nome}</td>
                        <td className="py-3.5 px-4">
                          <span className="inline-block px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-bold mb-1">
                            {rota.sentido}
                          </span>
                          <div className="text-[10px] text-slate-500 space-y-0.5 font-medium">
                            {(rota.sentido === 'Ida' || rota.sentido === 'Ida e Volta') && rota.horarioIdaInicio && (
                              <p className="flex items-center gap-1">
                                <span className="text-sky-700 font-bold">🌅 Ida ({rota.horarioIdaTurno || 'Manhã'}):</span> {rota.horarioIdaInicio}
                              </p>
                            )}
                            {(rota.sentido === 'Volta' || rota.sentido === 'Ida e Volta') && rota.horarioVoltaInicio && (
                              <p className="flex items-center gap-1">
                                <span className="text-indigo-700 font-bold">🌆 Volta ({rota.horarioVoltaTurno || 'Manhã'}):</span> {rota.horarioVoltaInicio}
                              </p>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          {rota.veiculo ? (
                            <div>
                              {rota.veiculo.nomeVeiculo && (
                                <p className="font-black text-sky-900 text-[11px]">
                                  "{rota.veiculo.nomeVeiculo}"
                                </p>
                              )}
                              <p className="font-bold text-slate-800">
                                {rota.veiculo.tipo} — {rota.veiculo.placa}
                              </p>
                              <p className="text-[10px] text-slate-500">
                                Cap: {rota.veiculo.capacidadeTotal || rota.veiculo.capacidadeSentados} pess.
                              </p>
                            </div>
                          ) : (
                            <span className="text-slate-400 italic">Sem veículo</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex flex-wrap gap-1 max-w-xs">
                            {rota.bairrosNomes && rota.bairrosNomes.length > 0 ? (
                              rota.bairrosNomes.map((bn, i) => (
                                <span
                                  key={i}
                                  className="px-2 py-0.5 bg-sky-50 text-sky-900 rounded-md border border-sky-100 text-[10px] font-semibold"
                                >
                                  {bn}
                                </span>
                              ))
                            ) : (
                              <span className="text-slate-400 italic">Nenhum bairro</span>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase ${
                              rota.status === 'Ativa'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {rota.status}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end space-x-1">
                            <button
                              onClick={() => setViewingRota(rota)}
                              className="p-1.5 text-slate-600 hover:text-sky-600 hover:bg-sky-50 rounded-lg transition-colors"
                              title="Visualizar Detalhes"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => handleOpenEditRota(rota)}
                              className="p-1.5 text-slate-600 hover:text-sky-600 hover:bg-sky-50 rounded-lg transition-colors"
                              title="Editar"
                            >
                              <Edit className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() =>
                                setDeleteTarget({
                                  type: 'rota',
                                  id: rota.id,
                                  title: `${rota.codigo} - ${rota.nome}`,
                                })
                              }
                              className="p-1.5 text-slate-600 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                              title="Excluir"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB CONTENT: BAIRROS */}
      {activeTab === 'bairros' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredBairros.length === 0 ? (
            <div className="col-span-full py-12 bg-white rounded-2xl border border-sky-100 text-center text-slate-400">
              Nenhum bairro cadastrado.
            </div>
          ) : (
            filteredBairros.map((bairro) => (
              <div
                key={bairro.id}
                className="bg-white p-5 rounded-2xl border border-sky-100 shadow-xs hover:shadow-md transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="text-base font-black text-slate-900">{bairro.nome}</h3>
                      <p className="text-xs text-slate-500 font-medium">
                        {bairro.municipio} — {bairro.uf || 'MG'}
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                        bairro.possuiTransporte
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {bairro.possuiTransporte ? 'Atendido' : 'Sem Cobertura'}
                    </span>
                  </div>

                  {bairro.pontoReferencia && (
                    <div className="mt-3 p-2.5 bg-slate-50 rounded-xl text-xs text-slate-700 flex items-start gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-sky-600 shrink-0 mt-0.5" />
                      <span>{bairro.pontoReferencia}</span>
                    </div>
                  )}
                </div>

                <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="text-[11px] font-bold text-sky-800">
                    {bairro.rotasVinculadasIds?.length || 0} rota(s) vinculada(s)
                  </span>
                  <div className="flex items-center space-x-1">
                    <button
                      onClick={() => handleOpenEditBairro(bairro)}
                      className="p-1.5 text-slate-600 hover:text-sky-600 hover:bg-sky-50 rounded-lg transition-colors"
                      title="Editar Bairro"
                    >
                      <Edit className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() =>
                        setDeleteTarget({
                          type: 'bairro',
                          id: bairro.id,
                          title: bairro.nome,
                        })
                      }
                      className="p-1.5 text-slate-600 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                      title="Excluir"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB CONTENT: VEÍCULOS */}
      {activeTab === 'veiculos' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredVeiculos.length === 0 ? (
            <div className="col-span-full py-12 bg-white rounded-2xl border border-sky-100 text-center text-slate-400">
              Nenhum veículo cadastrado.
            </div>
          ) : (
            filteredVeiculos.map((veiculo) => (
              <div
                key={veiculo.id}
                className="bg-white p-5 rounded-2xl border border-sky-100 shadow-xs hover:shadow-md transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between">
                    <div>
                      {veiculo.nomeVeiculo && (
                        <h4 className="text-xs font-black text-sky-900 uppercase tracking-wide mb-1">
                          "{veiculo.nomeVeiculo}"
                        </h4>
                      )}
                      <span className="text-[10px] font-bold uppercase tracking-wider text-sky-700 bg-sky-50 px-2 py-0.5 rounded-md">
                        {veiculo.tipo}
                      </span>
                      <h3 className="text-xl font-black text-slate-900 mt-1 font-mono">
                        {veiculo.placa}
                      </h3>
                      <p className="text-xs text-slate-500 font-medium">
                        {veiculo.marca} {veiculo.modelo} ({veiculo.ano || '—'})
                      </p>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase ${
                        veiculo.status === 'Ativo'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {veiculo.status}
                    </span>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
                    <div className="p-2.5 bg-slate-50 rounded-xl">
                      <span className="text-[10px] text-slate-500 font-bold block">
                        Capacidade Total
                      </span>
                      <span className="font-extrabold text-slate-900">
                        {veiculo.capacidadeTotal || veiculo.capacidadeSentados} pessoas
                      </span>
                      <p className="text-[9px] text-slate-500 mt-0.5">
                        ({veiculo.capacidadeSentados} sent. / {veiculo.capacidadeEmPe || 0} em pé)
                      </p>
                    </div>

                    <div className="p-2.5 bg-slate-50 rounded-xl">
                      <span className="text-[10px] text-slate-500 font-bold block">
                        Órgão Responsável
                      </span>
                      <span className="font-extrabold text-sky-900 truncate block">
                        {veiculo.orgaoResponsavel}
                      </span>
                    </div>
                  </div>

                  {veiculo.motoristaNome && (
                    <div className="mt-3 p-2.5 bg-sky-50/60 rounded-xl text-xs text-sky-950 flex items-center justify-between">
                      <span className="font-semibold">👤 Motorista: {veiculo.motoristaNome}</span>
                      {veiculo.motoristaContato && (
                        <span className="text-[10px] font-mono text-sky-800">
                          {veiculo.motoristaContato}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="text-[11px] font-semibold text-slate-500">
                    Cor: {veiculo.cor || 'Padrão'}
                  </span>
                  <div className="flex items-center space-x-1">
                    <button
                      onClick={() => handleOpenEditVeiculo(veiculo)}
                      className="p-1.5 text-slate-600 hover:text-sky-600 hover:bg-sky-50 rounded-lg transition-colors"
                      title="Editar Veículo"
                    >
                      <Edit className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() =>
                        setDeleteTarget({
                          type: 'veiculo',
                          id: veiculo.id,
                          title: `Placa ${veiculo.placa}`,
                        })
                      }
                      className="p-1.5 text-slate-600 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                      title="Excluir"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* QUESTIONÁRIO MODAL */}
      <DeclaracaoTransporteModal
        isOpen={isDeclaracaoModalOpen}
        onClose={() => setIsDeclaracaoModalOpen(false)}
        activeSchool={activeSchool}
        declaracao={declaracao}
        onSaveDeclaracao={handleSaveDeclaracao}
      />

      {/* ROTA FORM MODAL */}
      {isRotaModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/80 backdrop-blur-xs overflow-y-auto">
          <div className="relative w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-sky-100 my-auto overflow-hidden">
            <div className="px-6 py-4 bg-sky-900 text-white flex items-center justify-between">
              <h3 className="font-black text-lg flex items-center gap-2">
                <Navigation className="w-5 h-5 text-sky-300" />
                {editingRota ? 'Editar Rota' : 'Nova Rota de Transporte'}
              </h3>
              <button
                onClick={() => setIsRotaModalOpen(false)}
                className="p-1 text-sky-200 hover:text-white rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveRota} className="p-6 space-y-4 text-xs font-medium text-slate-700 max-h-[80vh] overflow-y-auto">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Código Rota *</label>
                  <input
                    type="text"
                    required
                    value={rotaForm.codigo}
                    onChange={(e) => setRotaForm({ ...rotaForm, codigo: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg font-mono font-bold"
                  />
                </div>

                <div className="col-span-2">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Nome / Identificação da Rota *</label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: Zona Rural Norte - Escola Central"
                    value={rotaForm.nome}
                    onChange={(e) => setRotaForm({ ...rotaForm, nome: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Sentido da Rota</label>
                  <select
                    value={rotaForm.sentido}
                    onChange={(e) =>
                      setRotaForm({ ...rotaForm, sentido: e.target.value as any })
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg font-bold text-sky-900"
                  >
                    <option value="Ida">Ida</option>
                    <option value="Volta">Volta</option>
                    <option value="Ida e Volta">Ida e Volta</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Status</label>
                  <select
                    value={rotaForm.status}
                    onChange={(e) =>
                      setRotaForm({ ...rotaForm, status: e.target.value as any })
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg font-bold"
                  >
                    <option value="Ativa">Ativa</option>
                    <option value="Inativa">Inativa</option>
                  </select>
                </div>
              </div>

              {/* Selection for Bairros por Sentido */}
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
                <span className="font-bold text-sky-900 text-xs block">
                  Bairros Atendidos por Sentido:
                </span>

                {(rotaForm.sentido === 'Ida' || rotaForm.sentido === 'Ida e Volta') && (
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      🌅 Bairros de IDA para a escola:
                    </label>
                    <div className="flex flex-wrap gap-2 max-h-28 overflow-y-auto p-2 bg-white rounded-lg border border-slate-200">
                      {currentSchoolBairros.map((b) => {
                        const checked = rotaForm.bairrosIdaIds.includes(b.id);
                        return (
                          <label
                            key={b.id}
                            className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                              checked
                                ? 'bg-sky-600 text-white border-sky-600'
                                : 'bg-slate-50 text-slate-700 border-slate-200'
                            }`}
                          >
                            <input
                              type="checkbox"
                              className="hidden"
                              checked={checked}
                              onChange={(e) => {
                                const newIds = e.target.checked
                                  ? [...rotaForm.bairrosIdaIds, b.id]
                                  : rotaForm.bairrosIdaIds.filter((id) => id !== b.id);
                                setRotaForm({ ...rotaForm, bairrosIdaIds: newIds });
                              }}
                            />
                            {b.nome}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                {(rotaForm.sentido === 'Volta' || rotaForm.sentido === 'Ida e Volta') && (
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      🌆 Bairros de VOLTA da escola:
                    </label>
                    <div className="flex flex-wrap gap-2 max-h-28 overflow-y-auto p-2 bg-white rounded-lg border border-slate-200">
                      {currentSchoolBairros.map((b) => {
                        const checked = rotaForm.bairrosVoltaIds.includes(b.id);
                        return (
                          <label
                            key={b.id}
                            className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                              checked
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-slate-50 text-slate-700 border-slate-200'
                            }`}
                          >
                            <input
                              type="checkbox"
                              className="hidden"
                              checked={checked}
                              onChange={(e) => {
                                const newIds = e.target.checked
                                  ? [...rotaForm.bairrosVoltaIds, b.id]
                                  : rotaForm.bairrosVoltaIds.filter((id) => id !== b.id);
                                setRotaForm({ ...rotaForm, bairrosVoltaIds: newIds });
                              }}
                            />
                            {b.nome}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Horários de Início por Turno (MANHÃ / TARDE / NOITE) e Sentido */}
              <div className="p-4 bg-sky-50/60 rounded-xl border border-sky-100 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sky-950 text-xs flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-sky-600" />
                    Horário de Atendimento por Turno
                  </span>
                  <span className="text-[10px] text-slate-500 font-semibold">
                    {rotaForm.sentido === 'Ida' && 'Exibindo apenas horário de IDA'}
                    {rotaForm.sentido === 'Volta' && 'Exibindo apenas horário de VOLTA'}
                    {rotaForm.sentido === 'Ida e Volta' && 'Exibindo horários de IDA e VOLTA'}
                  </span>
                </div>

                <div className={`grid ${rotaForm.sentido === 'Ida e Volta' ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'} gap-3`}>
                  {(rotaForm.sentido === 'Ida' || rotaForm.sentido === 'Ida e Volta') && (
                    <div className="p-3 bg-white rounded-xl border border-sky-200 space-y-2">
                      <label className="block text-[11px] font-bold text-sky-900">
                        🌅 Horário de IDA (Ida para a Escola):
                      </label>
                      <div>
                        <span className="text-[10px] text-slate-500 font-bold block mb-1">Turno:</span>
                        <div className="flex flex-wrap gap-1 mb-2">
                          {(['Manhã', 'Tarde', 'Noite', 'Integral', 'Outro'] as const).map((t) => {
                            const selected = (rotaForm.horarioIdaTurno || '')
                              .split(',')
                              .map((s) => s.trim())
                              .includes(t);
                            return (
                              <button
                                key={t}
                                type="button"
                                onClick={() => {
                                  const currentList = (rotaForm.horarioIdaTurno || '')
                                    .split(',')
                                    .map((s) => s.trim())
                                    .filter(Boolean);
                                  let nextList: string[];
                                  if (currentList.includes(t)) {
                                    nextList = currentList.filter((x) => x !== t);
                                  } else {
                                    nextList = [...currentList, t];
                                  }
                                  setRotaForm({
                                    ...rotaForm,
                                    horarioIdaTurno: nextList.join(', ') || 'Manhã',
                                  });
                                }}
                                className={`px-2.5 py-1 text-[11px] font-bold rounded-lg transition-all flex items-center gap-1 ${
                                  selected
                                    ? 'bg-sky-600 text-white shadow-xs ring-1 ring-sky-300'
                                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 border border-slate-200'
                                }`}
                              >
                                {selected && <Check className="w-3 h-3" />}
                                {t}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-600 font-bold mb-1">
                          Horário da Rota ({rotaForm.horarioIdaTurno}):
                        </label>
                        <input
                          type="text"
                          placeholder="Ex: 06:30"
                          value={rotaForm.horarioIdaInicio}
                          onChange={(e) => setRotaForm({ ...rotaForm, horarioIdaInicio: e.target.value })}
                          className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono font-bold"
                        />
                      </div>
                    </div>
                  )}

                  {(rotaForm.sentido === 'Volta' || rotaForm.sentido === 'Ida e Volta') && (
                    <div className="p-3 bg-white rounded-xl border border-indigo-200 space-y-2">
                      <label className="block text-[11px] font-bold text-indigo-900">
                        🌆 Horário de VOLTA (Retorno da Escola):
                      </label>
                      <div>
                        <span className="text-[10px] text-slate-500 font-bold block mb-1">Turno:</span>
                        <div className="flex flex-wrap gap-1 mb-2">
                          {(['Manhã', 'Tarde', 'Noite', 'Integral', 'Outro'] as const).map((t) => {
                            const selected = (rotaForm.horarioVoltaTurno || '')
                              .split(',')
                              .map((s) => s.trim())
                              .includes(t);
                            return (
                              <button
                                key={t}
                                type="button"
                                onClick={() => {
                                  const currentList = (rotaForm.horarioVoltaTurno || '')
                                    .split(',')
                                    .map((s) => s.trim())
                                    .filter(Boolean);
                                  let nextList: string[];
                                  if (currentList.includes(t)) {
                                    nextList = currentList.filter((x) => x !== t);
                                  } else {
                                    nextList = [...currentList, t];
                                  }
                                  setRotaForm({
                                    ...rotaForm,
                                    horarioVoltaTurno: nextList.join(', ') || 'Manhã',
                                  });
                                }}
                                className={`px-2.5 py-1 text-[11px] font-bold rounded-lg transition-all flex items-center gap-1 ${
                                  selected
                                    ? 'bg-indigo-600 text-white shadow-xs ring-1 ring-indigo-300'
                                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 border border-slate-200'
                                }`}
                              >
                                {selected && <Check className="w-3 h-3" />}
                                {t}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-600 font-bold mb-1">
                          Horário da Rota ({rotaForm.horarioVoltaTurno}):
                        </label>
                        <input
                          type="text"
                          placeholder="Ex: 12:15"
                          value={rotaForm.horarioVoltaInicio}
                          onChange={(e) => setRotaForm({ ...rotaForm, horarioVoltaInicio: e.target.value })}
                          className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono font-bold"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Veículo Association with Rich Detail */}
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
                <label className="block text-[11px] font-bold text-slate-800">
                  🚍 Selecionar Veículo / Ônibus Atribuído à Rota:
                </label>
                <select
                  value={rotaForm.veiculoId}
                  onChange={(e) => setRotaForm({ ...rotaForm, veiculoId: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-bold text-xs text-slate-900 focus:ring-2 focus:ring-sky-500"
                >
                  <option value="">Nenhum veículo selecionado</option>
                  {currentSchoolVeiculos.map((v) => {
                    const displayName = v.nomeVeiculo ? `"${v.nomeVeiculo}" — ` : '';
                    return (
                      <option key={v.id} value={v.id}>
                        {displayName}{v.tipo} | Placa: {v.placa} | {v.marca} {v.modelo} | Cap: {v.capacidadeTotal || v.capacidadeSentados} pess. | Motorista: {v.motoristaNome || 'N/I'} ({v.orgaoResponsavel})
                      </option>
                    );
                  })}
                </select>

                {/* Detailed Card for selected vehicle */}
                {(() => {
                  const selV = currentSchoolVeiculos.find((v) => v.id === rotaForm.veiculoId);
                  if (!selV) {
                    return (
                      <div className="p-2.5 bg-amber-50 rounded-lg border border-amber-200 text-amber-900 text-[11px] flex items-center gap-2 font-medium">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                        <span>Nenhum veículo atribuído a esta rota ainda.</span>
                      </div>
                    );
                  }
                  return (
                    <div className="p-3 bg-white rounded-lg border border-sky-200 shadow-2xs space-y-2">
                      <div className="flex items-start justify-between">
                        <div className="flex items-center space-x-2">
                          <div className="p-2 bg-sky-100 text-sky-800 rounded-lg shrink-0">
                            <Bus className="w-5 h-5" />
                          </div>
                          <div>
                            <h4 className="font-extrabold text-slate-900 text-xs">
                              {selV.nomeVeiculo || selV.tipo}
                            </h4>
                            <p className="text-[10px] font-mono text-sky-800 font-bold">
                              PLACA: {selV.placa} {selV.marca && `(${selV.marca} ${selV.modelo})`}
                            </p>
                          </div>
                        </div>
                        <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 font-extrabold text-[10px] rounded-md">
                          {selV.status}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-[10px] pt-2 border-t border-slate-100">
                        <div>
                          <span className="text-slate-500 block font-semibold">Motorista</span>
                          <span className="font-bold text-slate-800 truncate block">
                            {selV.motoristaNome || 'Não informado'}
                          </span>
                          {selV.motoristaContato && (
                            <span className="text-slate-500 font-mono text-[9px] block">
                              {selV.motoristaContato}
                            </span>
                          )}
                        </div>
                        <div>
                          <span className="text-slate-500 block font-semibold">Lotação Total</span>
                          <span className="font-bold text-slate-800 block">
                            {selV.capacidadeTotal || selV.capacidadeSentados} pessoas
                          </span>
                          <span className="text-slate-400 text-[9px] block">
                            ({selV.capacidadeSentados} sent. / {selV.capacidadeEmPe || 0} em pé)
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block font-semibold">Órgão Responsável</span>
                          <span className="font-bold text-sky-900 block truncate">
                            {selV.orgaoResponsavel}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Observações:</label>
                <textarea
                  rows={2}
                  value={rotaForm.observacoes}
                  onChange={(e) => setRotaForm({ ...rotaForm, observacoes: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setIsRotaModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-6 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-xl font-bold shadow-md"
                >
                  Salvar Rota no Banco
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* VEÍCULO FORM MODAL */}
      {isVeiculoModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/80 backdrop-blur-xs overflow-y-auto">
          <div className="relative w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-sky-100 my-auto overflow-hidden">
            <div className="px-6 py-4 bg-sky-900 text-white flex items-center justify-between">
              <h3 className="font-black text-lg flex items-center gap-2">
                <Truck className="w-5 h-5 text-sky-300" />
                {editingVeiculo ? 'Editar Veículo' : 'Novo Veículo da Frota'}
              </h3>
              <button
                onClick={() => setIsVeiculoModalOpen(false)}
                className="p-1 text-sky-200 hover:text-white rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveVeiculo} className="p-6 space-y-4 text-xs font-medium text-slate-700">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Nome / Identificador do Veículo (Opcional)
                </label>
                <input
                  type="text"
                  placeholder="Ex: Ônibus 01 - Amarelinho da Serra / Kombi Rural"
                  value={veiculoForm.nomeVeiculo}
                  onChange={(e) => setVeiculoForm({ ...veiculoForm, nomeVeiculo: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg font-bold text-slate-900"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Tipo de Veículo</label>
                  <select
                    value={veiculoForm.tipo}
                    onChange={(e) => setVeiculoForm({ ...veiculoForm, tipo: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg font-bold"
                  >
                    <option value="Ônibus">Ônibus</option>
                    <option value="Micro-ônibus">Micro-ônibus</option>
                    <option value="Van">Van</option>
                    <option value="Kombi">Kombi</option>
                    <option value="Aquaviário">Aquaviário</option>
                    <option value="Outro">Outro</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Placa *</label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: ABC-1234"
                    value={veiculoForm.placa}
                    onChange={(e) => setVeiculoForm({ ...veiculoForm, placa: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg font-mono font-bold uppercase"
                  />
                </div>
              </div>

              {/* Capacidade Sentados + Em Pé com cálculo automático */}
              <div className="p-4 bg-sky-50 rounded-xl border border-sky-200 space-y-2">
                <span className="font-bold text-sky-950 block text-xs">Capacidade do Veículo:</span>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600 mb-1">Sentados</label>
                    <input
                      type="number"
                      min={0}
                      value={veiculoForm.capacidadeSentados}
                      onChange={(e) =>
                        setVeiculoForm({ ...veiculoForm, capacidadeSentados: Number(e.target.value) })
                      }
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-extrabold text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-600 mb-1">Em Pé</label>
                    <input
                      type="number"
                      min={0}
                      value={veiculoForm.capacidadeEmPe}
                      onChange={(e) =>
                        setVeiculoForm({ ...veiculoForm, capacidadeEmPe: Number(e.target.value) })
                      }
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-extrabold text-slate-900"
                    />
                  </div>

                  <div className="bg-white p-2 rounded-lg border border-sky-300 flex flex-col justify-center items-center">
                    <span className="text-[9px] font-extrabold text-sky-700 uppercase">Capacidade Total</span>
                    <span className="text-base font-black text-sky-900">
                      {Number(veiculoForm.capacidadeSentados || 0) + Number(veiculoForm.capacidadeEmPe || 0)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Cor</label>
                  <input
                    type="text"
                    value={veiculoForm.cor}
                    onChange={(e) => setVeiculoForm({ ...veiculoForm, cor: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Marca</label>
                  <input
                    type="text"
                    placeholder="Ex: Mercedes-Benz"
                    value={veiculoForm.marca}
                    onChange={(e) => setVeiculoForm({ ...veiculoForm, marca: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Modelo / Ano</label>
                  <input
                    type="text"
                    placeholder="OF-1519 / 2022"
                    value={veiculoForm.modelo}
                    onChange={(e) => setVeiculoForm({ ...veiculoForm, modelo: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Motorista</label>
                  <input
                    type="text"
                    placeholder="Nome do motorista"
                    value={veiculoForm.motoristaNome}
                    onChange={(e) => setVeiculoForm({ ...veiculoForm, motoristaNome: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Contato Motorista</label>
                  <input
                    type="text"
                    placeholder="(31) 99887-1122"
                    value={veiculoForm.motoristaContato}
                    onChange={(e) => setVeiculoForm({ ...veiculoForm, motoristaContato: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Órgão Responsável</label>
                  <select
                    value={veiculoForm.orgaoResponsavel}
                    onChange={(e) => setVeiculoForm({ ...veiculoForm, orgaoResponsavel: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg font-bold"
                  >
                    <option value="Prefeitura Municipal">Prefeitura Municipal</option>
                    <option value="Estado">Estado</option>
                    <option value="Terceirizado">Terceirizado</option>
                    <option value="Outro">Outro</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Status</label>
                  <select
                    value={veiculoForm.status}
                    onChange={(e) =>
                      setVeiculoForm({ ...veiculoForm, status: e.target.value as any })
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg font-bold"
                  >
                    <option value="Ativo">Ativo</option>
                    <option value="Inativo">Inativo</option>
                  </select>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setIsVeiculoModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-6 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-xl font-bold shadow-md"
                >
                  Salvar Veículo no Banco
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* BAIRRO FORM MODAL */}
      {isBairroModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/80 backdrop-blur-xs overflow-y-auto">
          <div className="relative w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-sky-100 my-auto overflow-hidden">
            <div className="px-6 py-4 bg-sky-900 text-white flex items-center justify-between">
              <h3 className="font-black text-lg flex items-center gap-2">
                <MapPin className="w-5 h-5 text-sky-300" />
                {editingBairro ? 'Editar Bairro' : 'Cadastrar Bairro'}
              </h3>
              <button
                onClick={() => setIsBairroModalOpen(false)}
                className="p-1 text-sky-200 hover:text-white rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveBairro} className="p-6 space-y-4 text-xs font-medium text-slate-700">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Nome do Bairro *</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Comunidade São José"
                  value={bairroForm.nome}
                  onChange={(e) => setBairroForm({ ...bairroForm, nome: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg font-bold"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Município</label>
                  <input
                    type="text"
                    value={bairroForm.municipio}
                    onChange={(e) => setBairroForm({ ...bairroForm, municipio: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">UF</label>
                  <input
                    type="text"
                    value={bairroForm.uf}
                    onChange={(e) => setBairroForm({ ...bairroForm, uf: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg uppercase text-center font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Ponto de Referência</label>
                <input
                  type="text"
                  placeholder="Ex: Próximo à Igreja Matriz"
                  value={bairroForm.pontoReferencia}
                  onChange={(e) => setBairroForm({ ...bairroForm, pontoReferencia: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="pt-2">
                <label className="flex items-center space-x-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bairroForm.possuiTransporte}
                    onChange={(e) =>
                      setBairroForm({ ...bairroForm, possuiTransporte: e.target.checked })
                    }
                    className="rounded text-sky-600 focus:ring-sky-500 w-4 h-4"
                  />
                  <span className="font-bold text-slate-800">
                    Atendido pelo Transporte Escolar
                  </span>
                </label>
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setIsBairroModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-6 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-xl font-bold shadow-md"
                >
                  Salvar Bairro no Banco
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* VIEW ROTA MODAL */}
      {viewingRota && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/80 backdrop-blur-xs">
          <div className="relative w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-sky-100 my-auto p-6 space-y-4">
            <div className="flex items-start justify-between border-b pb-3">
              <div>
                <span className="text-xs font-mono font-bold text-sky-700">{viewingRota.codigo}</span>
                <h3 className="text-lg font-black text-slate-900">{viewingRota.nome}</h3>
              </div>
              <button
                onClick={() => setViewingRota(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2 p-3 bg-slate-50 rounded-xl">
                <div>
                  <span className="text-[10px] text-slate-500 font-bold block">Sentido</span>
                  <span className="font-extrabold text-slate-900">{viewingRota.sentido}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 font-bold block">Status</span>
                  <span className="font-extrabold text-emerald-700">{viewingRota.status}</span>
                </div>
              </div>

              {viewingRota.veiculo && (
                <div className="p-3 bg-sky-50/70 rounded-xl">
                  <span className="text-[10px] text-sky-800 font-bold block">Veículo Atribuído</span>
                  <p className="font-bold text-slate-900">
                    {viewingRota.veiculo.tipo} — Placa {viewingRota.veiculo.placa}
                  </p>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Motorista: {viewingRota.veiculo.motoristaNome || 'Não informado'} | Cap:{' '}
                    {viewingRota.veiculo.capacidadeTotal || viewingRota.veiculo.capacidadeSentados} pess.
                  </p>
                </div>
              )}

              <div>
                <span className="font-bold text-slate-700 block mb-1">Bairros Atendidos:</span>
                <div className="flex flex-wrap gap-1.5">
                  {viewingRota.bairrosNomes?.map((bn, i) => (
                    <span
                      key={i}
                      className="px-2.5 py-1 bg-sky-100 text-sky-900 rounded-lg text-xs font-semibold"
                    >
                      {bn}
                    </span>
                  ))}
                </div>
              </div>

              {viewingRota.observacoes && (
                <div className="p-3 bg-amber-50 rounded-xl border border-amber-200">
                  <span className="font-bold text-amber-900 block mb-0.5">Observações:</span>
                  <p className="text-amber-950 text-xs">{viewingRota.observacoes}</p>
                </div>
              )}
            </div>

            <div className="pt-2 flex justify-end">
              <button
                onClick={() => setViewingRota(null)}
                className="px-5 py-2 bg-slate-800 text-white font-bold rounded-xl text-xs"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE TARGET CONFIRMATION MODAL */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/80 backdrop-blur-xs">
          <div className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl border border-rose-100 my-auto p-6 space-y-4 text-center">
            <div className="p-3 bg-rose-100 text-rose-600 rounded-full w-12 h-12 mx-auto flex items-center justify-center">
              <AlertTriangle className="w-6 h-6" />
            </div>

            <div>
              <h3 className="text-base font-black text-slate-900">Confirmar Exclusão</h3>
              <p className="text-xs text-slate-600 mt-1">
                Tem certeza que deseja excluir <strong>"{deleteTarget.title}"</strong>? Esta ação
                será refletida no banco de dados.
              </p>
            </div>

            <div className="flex items-center justify-center space-x-3 pt-2">
              <button
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl"
              >
                Cancelar
              </button>
              <button
                onClick={handleConfirmDelete}
                className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl shadow-md"
              >
                Sim, Excluir do Banco
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
