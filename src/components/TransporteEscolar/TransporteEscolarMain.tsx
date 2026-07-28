import React, { useState, useMemo } from 'react';
import { School, Student } from '../../types/student';
import { BairroTransporte, VeiculoTransporte, RotaTransporte } from '../../types/transporteEscolar';
import { INITIAL_BAIRROS, INITIAL_VEICULOS, INITIAL_ROTAS } from '../../data/mockTransporteEscolar';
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

  // State scoped per school
  const [bairros, setBairros] = useState<BairroTransporte[]>(INITIAL_BAIRROS);
  const [veiculos, setVeiculos] = useState<VeiculoTransporte[]>(INITIAL_VEICULOS);
  const [rotas, setRotas] = useState<RotaTransporte[]>(INITIAL_ROTAS);

  // Search & Filter State
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('TODOS');
  const [filterSentido, setFilterSentido] = useState<string>('TODOS');
  const [filterOrgao, setFilterOrgao] = useState<string>('TODOS');

  // Modal States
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
    // inline vehicle fields if creating new
    inlineTipo: string;
    inlinePlaca: string;
    inlineCor: string;
    inlineMarca: string;
    inlineModelo: string;
    inlineAno: number;
    inlineCapacidade: number;
    inlineOrgao: string;
    bairrosIds: string[];
    observacoes: string;
  }>({
    codigo: '',
    nome: '',
    sentido: 'Ida e Volta',
    status: 'Ativa',
    veiculoId: '',
    inlineTipo: 'Ônibus',
    inlinePlaca: '',
    inlineCor: 'Amarelo',
    inlineMarca: '',
    inlineModelo: '',
    inlineAno: new Date().getFullYear(),
    inlineCapacidade: 40,
    inlineOrgao: 'Prefeitura Municipal',
    bairrosIds: [],
    observacoes: '',
  });

  // Form State for Bairro Modal
  const [bairroForm, setBairroForm] = useState<{
    nome: string;
    municipio: string;
    possuiTransporte: boolean;
  }>({
    nome: '',
    municipio: activeSchool.city || 'Belo Horizonte',
    possuiTransporte: true,
  });

  // Form State for Veiculo Modal
  const [veiculoForm, setVeiculoForm] = useState<{
    tipo: string;
    placa: string;
    cor: string;
    marca: string;
    modelo: string;
    ano: number;
    capacidade: number;
    orgaoResponsavel: string;
  }>({
    tipo: 'Ônibus',
    placa: '',
    cor: 'Amarelo',
    marca: '',
    modelo: '',
    ano: new Date().getFullYear(),
    capacidade: 40,
    orgaoResponsavel: 'Prefeitura Municipal',
  });

  // Open Modals Helpers
  const handleOpenNewRota = () => {
    setEditingRota(null);
    setRotaForm({
      codigo: String(currentSchoolRotas.length + 1).padStart(3, '0'),
      nome: '',
      sentido: 'Ida e Volta',
      status: 'Ativa',
      veiculoId: currentSchoolVeiculos[0]?.id || '',
      inlineTipo: 'Ônibus',
      inlinePlaca: '',
      inlineCor: 'Amarelo',
      inlineMarca: '',
      inlineModelo: '',
      inlineAno: 2023,
      inlineCapacidade: 40,
      inlineOrgao: 'Prefeitura Municipal',
      bairrosIds: currentSchoolBairros.filter((b) => b.possuiTransporte).slice(0, 2).map((b) => b.id),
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
      veiculoId: rota.veiculo.id || '',
      inlineTipo: rota.veiculo.tipo,
      inlinePlaca: rota.veiculo.placa,
      inlineCor: rota.veiculo.cor || '',
      inlineMarca: rota.veiculo.marca || '',
      inlineModelo: rota.veiculo.modelo || '',
      inlineAno: rota.veiculo.ano || 2022,
      inlineCapacidade: rota.veiculo.capacidade || 40,
      inlineOrgao: rota.veiculo.orgaoResponsavel || 'Prefeitura Municipal',
      bairrosIds: rota.bairrosIds || [],
      observacoes: rota.observacoes || '',
    });
    setIsRotaModalOpen(true);
  };

  const handleOpenNewBairro = () => {
    setEditingBairro(null);
    setBairroForm({
      nome: '',
      municipio: activeSchool.city || 'Belo Horizonte',
      possuiTransporte: true,
    });
    setIsBairroModalOpen(true);
  };

  const handleOpenEditBairro = (bairro: BairroTransporte) => {
    setEditingBairro(bairro);
    setBairroForm({
      nome: bairro.nome,
      municipio: bairro.municipio,
      possuiTransporte: bairro.possuiTransporte,
    });
    setIsBairroModalOpen(true);
  };

  const handleOpenNewVeiculo = () => {
    setEditingVeiculo(null);
    setVeiculoForm({
      tipo: 'Ônibus',
      placa: '',
      cor: 'Amarelo',
      marca: '',
      modelo: '',
      ano: new Date().getFullYear(),
      capacidade: 40,
      orgaoResponsavel: 'Prefeitura Municipal',
    });
    setIsVeiculoModalOpen(true);
  };

  const handleOpenEditVeiculo = (veiculo: VeiculoTransporte) => {
    setEditingVeiculo(veiculo);
    setVeiculoForm({
      tipo: veiculo.tipo,
      placa: veiculo.placa,
      cor: veiculo.cor || 'Amarelo',
      marca: veiculo.marca || '',
      modelo: veiculo.modelo || '',
      ano: veiculo.ano || 2022,
      capacidade: veiculo.capacidade || 40,
      orgaoResponsavel: veiculo.orgaoResponsavel || 'Prefeitura Municipal',
    });
    setIsVeiculoModalOpen(true);
  };

  // Save Rota
  const handleSaveRota = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rotaForm.nome.trim()) {
      onShowToast('Informe o nome da rota.', 'warning');
      return;
    }
    if (rotaForm.bairrosIds.length === 0) {
      onShowToast('Selecione ao menos um bairro cadastrado para esta rota.', 'warning');
      return;
    }

    // Determine vehicle
    let selectedVeiculo: VeiculoTransporte;
    const existingVeic = currentSchoolVeiculos.find((v) => v.id === rotaForm.veiculoId);

    if (existingVeic) {
      selectedVeiculo = existingVeic;
    } else {
      selectedVeiculo = {
        id: `vei-${Date.now()}`,
        escolaId: activeSchool.id,
        tipo: rotaForm.inlineTipo,
        placa: rotaForm.inlinePlaca || 'SEM-PLACA',
        cor: rotaForm.inlineCor,
        marca: rotaForm.inlineMarca,
        modelo: rotaForm.inlineModelo,
        ano: rotaForm.inlineAno,
        capacidade: rotaForm.inlineCapacidade,
        orgaoResponsavel: rotaForm.inlineOrgao,
      };
      setVeiculos((prev) => [selectedVeiculo, ...prev]);
    }

    const selectedBairrosObj = currentSchoolBairros.filter((b) => rotaForm.bairrosIds.includes(b.id));
    const selectedBairrosNomes = selectedBairrosObj.map((b) => b.nome);

    if (editingRota) {
      const updatedRota: RotaTransporte = {
        ...editingRota,
        codigo: rotaForm.codigo,
        nome: rotaForm.nome,
        sentido: rotaForm.sentido,
        status: rotaForm.status,
        veiculo: selectedVeiculo,
        bairrosIds: rotaForm.bairrosIds,
        bairrosNomes: selectedBairrosNomes,
        observacoes: rotaForm.observacoes,
      };
      setRotas((prev) => prev.map((r) => (r.id === editingRota.id ? updatedRota : r)));
      onShowToast(`Rota ${updatedRota.codigo} - ${updatedRota.nome} atualizada com sucesso!`, 'success');
    } else {
      const newRota: RotaTransporte = {
        id: `rot-${Date.now()}`,
        escolaId: activeSchool.id,
        codigo: rotaForm.codigo,
        nome: rotaForm.nome,
        sentido: rotaForm.sentido,
        status: rotaForm.status,
        veiculo: selectedVeiculo,
        bairrosIds: rotaForm.bairrosIds,
        bairrosNomes: selectedBairrosNomes,
        observacoes: rotaForm.observacoes,
      };
      setRotas((prev) => [newRota, ...prev]);
      onShowToast(`Rota ${newRota.codigo} - ${newRota.nome} cadastrada com sucesso!`, 'success');
    }

    setIsRotaModalOpen(false);
  };

  // Save Bairro
  const handleSaveBairro = (e: React.FormEvent) => {
    e.preventDefault();
    const nomeNormalized = bairroForm.nome.trim();
    if (!nomeNormalized) {
      onShowToast('Informe o nome do bairro ou comunidade.', 'warning');
      return;
    }

    // REGRA 2: Não permitir bairro duplicado dentro da mesma escola
    const isDuplicate = currentSchoolBairros.some(
      (b) =>
        b.nome.toLowerCase() === nomeNormalized.toLowerCase() &&
        (!editingBairro || b.id !== editingBairro.id)
    );

    if (isDuplicate) {
      onShowToast(`O bairro/comunidade "${nomeNormalized}" já está cadastrado nesta escola.`, 'warning');
      return;
    }

    if (editingBairro) {
      const updatedBairro: BairroTransporte = {
        ...editingBairro,
        nome: nomeNormalized,
        municipio: bairroForm.municipio,
        possuiTransporte: bairroForm.possuiTransporte,
      };
      setBairros((prev) => prev.map((b) => (b.id === editingBairro.id ? updatedBairro : b)));
      onShowToast(`Bairro ${updatedBairro.nome} atualizado com sucesso!`, 'success');
    } else {
      const newBairro: BairroTransporte = {
        id: `bai-${Date.now()}`,
        escolaId: activeSchool.id,
        nome: nomeNormalized,
        municipio: bairroForm.municipio,
        possuiTransporte: bairroForm.possuiTransporte,
        rotasVinculadasIds: [],
      };
      setBairros((prev) => [newBairro, ...prev]);
      onShowToast(`Bairro ${newBairro.nome} cadastrado com sucesso!`, 'success');
    }

    setIsBairroModalOpen(false);
  };

  // Save Veiculo
  const handleSaveVeiculo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!veiculoForm.placa.trim()) {
      onShowToast('Informe a placa do veículo.', 'warning');
      return;
    }

    if (editingVeiculo) {
      const updatedVeiculo: VeiculoTransporte = {
        ...editingVeiculo,
        tipo: veiculoForm.tipo,
        placa: veiculoForm.placa.toUpperCase(),
        cor: veiculoForm.cor,
        marca: veiculoForm.marca,
        modelo: veiculoForm.modelo,
        ano: veiculoForm.ano,
        capacidade: veiculoForm.capacidade,
        orgaoResponsavel: veiculoForm.orgaoResponsavel,
      };
      setVeiculos((prev) => prev.map((v) => (v.id === editingVeiculo.id ? updatedVeiculo : v)));
      onShowToast(`Veículo ${updatedVeiculo.placa} atualizado com sucesso!`, 'success');
    } else {
      const newVeiculo: VeiculoTransporte = {
        id: `vei-${Date.now()}`,
        escolaId: activeSchool.id,
        tipo: veiculoForm.tipo,
        placa: veiculoForm.placa.toUpperCase(),
        cor: veiculoForm.cor,
        marca: veiculoForm.marca,
        modelo: veiculoForm.modelo,
        ano: veiculoForm.ano,
        capacidade: veiculoForm.capacidade,
        orgaoResponsavel: veiculoForm.orgaoResponsavel,
      };
      setVeiculos((prev) => [newVeiculo, ...prev]);
      onShowToast(`Veículo ${newVeiculo.placa} cadastrado com sucesso!`, 'success');
    }

    setIsVeiculoModalOpen(false);
  };

  // Handle Delete Confirmation
  const handleConfirmDelete = () => {
    if (!deleteTarget) return;

    if (deleteTarget.type === 'rota') {
      setRotas((prev) => prev.filter((r) => r.id !== deleteTarget.id));
      onShowToast(`Rota "${deleteTarget.title}" removida com sucesso.`, 'info');
    } else if (deleteTarget.type === 'bairro') {
      setBairros((prev) => prev.filter((b) => b.id !== deleteTarget.id));
      onShowToast(`Bairro "${deleteTarget.title}" removido com sucesso.`, 'info');
    } else if (deleteTarget.type === 'veiculo') {
      setVeiculos((prev) => prev.filter((v) => v.id !== deleteTarget.id));
      onShowToast(`Veículo "${deleteTarget.title}" removido com sucesso.`, 'info');
    }

    setDeleteTarget(null);
  };

  // Filtered Rotas for Table
  const filteredRotas = useMemo(() => {
    return currentSchoolRotas.filter((rota) => {
      const matchesSearch =
        rota.codigo.toLowerCase().includes(searchTerm.toLowerCase()) ||
        rota.nome.toLowerCase().includes(searchTerm.toLowerCase()) ||
        rota.veiculo.placa.toLowerCase().includes(searchTerm.toLowerCase()) ||
        rota.bairrosNomes?.some((b) => b.toLowerCase().includes(searchTerm.toLowerCase()));

      const matchesStatus = filterStatus === 'TODOS' || rota.status === filterStatus;
      const matchesSentido = filterSentido === 'TODOS' || rota.sentido === filterSentido;
      const matchesOrgao = filterOrgao === 'TODOS' || rota.veiculo.orgaoResponsavel === filterOrgao;

      return matchesSearch && matchesStatus && matchesSentido && matchesOrgao;
    });
  }, [currentSchoolRotas, searchTerm, filterStatus, filterSentido, filterOrgao]);

  // Filtered Bairros for Table
  const filteredBairros = useMemo(() => {
    return currentSchoolBairros.filter((bairro) => {
      const matchesSearch =
        bairro.nome.toLowerCase().includes(searchTerm.toLowerCase()) ||
        bairro.municipio.toLowerCase().includes(searchTerm.toLowerCase());

      const matchesStatus =
        filterStatus === 'TODOS' ||
        (filterStatus === 'SIM' && bairro.possuiTransporte) ||
        (filterStatus === 'NAO' && !bairro.possuiTransporte);

      return matchesSearch && matchesStatus;
    });
  }, [currentSchoolBairros, searchTerm, filterStatus]);

  // Filtered Veiculos for Table
  const filteredVeiculos = useMemo(() => {
    return currentSchoolVeiculos.filter((veiculo) => {
      const matchesSearch =
        veiculo.placa.toLowerCase().includes(searchTerm.toLowerCase()) ||
        veiculo.tipo.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (veiculo.marca && veiculo.marca.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (veiculo.modelo && veiculo.modelo.toLowerCase().includes(searchTerm.toLowerCase()));

      const matchesOrgao = filterOrgao === 'TODOS' || veiculo.orgaoResponsavel === filterOrgao;

      return matchesSearch && matchesOrgao;
    });
  }, [currentSchoolVeiculos, searchTerm, filterOrgao]);

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Module Title Header */}
      <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200/90 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2 text-xs font-black text-sky-700 uppercase tracking-widest mb-1">
            <Bus className="w-4 h-4" />
            <span>ESCOLA / Transporte Escolar</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-800 tracking-tight">
            Transporte Escolar
          </h1>
          <p className="text-xs sm:text-sm font-medium text-slate-500 mt-0.5">
            Gerencie rotas, veículos e regiões atendidas pelo transporte escolar na unidade <strong className="text-slate-700 font-bold">{activeSchool.name}</strong>.
          </p>
        </div>

        {/* Primary Action Button */}
        <div className="flex items-center space-x-2">
          {activeTab === 'rotas' && (
            <button
              onClick={handleOpenNewRota}
              className="px-4 py-2.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center space-x-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>+ Nova Rota</span>
            </button>
          )}

          {activeTab === 'bairros' && (
            <button
              onClick={handleOpenNewBairro}
              className="px-4 py-2.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center space-x-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>+ Novo Bairro</span>
            </button>
          )}

          {activeTab === 'veiculos' && (
            <button
              onClick={handleOpenNewVeiculo}
              className="px-4 py-2.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center space-x-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>+ Novo Veículo</span>
            </button>
          )}
        </div>
      </div>

      {/* Summary Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Total de Rotas */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs flex items-center space-x-4">
          <div className="p-3 bg-sky-50 text-sky-600 rounded-xl border border-sky-100">
            <Navigation className="w-6 h-6" />
          </div>
          <div>
            <span className="text-2xl font-black text-slate-800 tracking-tight block">
              {activeRotasCount}
            </span>
            <span className="text-xs font-bold text-slate-500">Rotas ativas</span>
          </div>
        </div>

        {/* Card 2: Veículos */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs flex items-center space-x-4">
          <div className="p-3 bg-amber-50 text-amber-600 rounded-xl border border-amber-100">
            <Truck className="w-6 h-6" />
          </div>
          <div>
            <span className="text-2xl font-black text-slate-800 tracking-tight block">
              {totalVeiculosCount}
            </span>
            <span className="text-xs font-bold text-slate-500">Veículos cadastrados</span>
          </div>
        </div>

        {/* Card 3: Bairros Atendidos */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs flex items-center space-x-4">
          <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl border border-emerald-100">
            <MapPin className="w-6 h-6" />
          </div>
          <div>
            <span className="text-2xl font-black text-slate-800 tracking-tight block">
              {totalBairrosCount}
            </span>
            <span className="text-xs font-bold text-slate-500">Regiões cadastradas</span>
          </div>
        </div>

        {/* Card 4: Alunos com Transporte */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs flex items-center space-x-4">
          <div className="p-3 bg-indigo-50 text-indigo-600 rounded-xl border border-indigo-100">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <span className="text-2xl font-black text-slate-800 tracking-tight block">
              {studentsWithTransportCount}
            </span>
            <span className="text-xs font-bold text-slate-500">Utilizam transporte escolar</span>
          </div>
        </div>
      </div>

      {/* Internal Navigation Tabs */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-1.5 shadow-2xs flex items-center space-x-2">
        <button
          onClick={() => {
            setActiveTab('rotas');
            setSearchTerm('');
          }}
          className={`flex-1 py-2.5 px-4 rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center space-x-2 ${
            activeTab === 'rotas'
              ? 'bg-sky-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Navigation className="w-4 h-4" />
          <span>Rotas</span>
        </button>

        <button
          onClick={() => {
            setActiveTab('bairros');
            setSearchTerm('');
          }}
          className={`flex-1 py-2.5 px-4 rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center space-x-2 ${
            activeTab === 'bairros'
              ? 'bg-sky-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <MapPin className="w-4 h-4" />
          <span>Bairros / Áreas</span>
        </button>

        <button
          onClick={() => {
            setActiveTab('veiculos');
            setSearchTerm('');
          }}
          className={`flex-1 py-2.5 px-4 rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center space-x-2 ${
            activeTab === 'veiculos'
              ? 'bg-sky-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Truck className="w-4 h-4" />
          <span>Veículos</span>
        </button>
      </div>

      {/* SEARCH AND FILTERS BAR */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          {/* Search Box */}
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              type="text"
              placeholder={
                activeTab === 'rotas'
                  ? 'Buscar rota por código, nome, veículo ou bairro...'
                  : activeTab === 'bairros'
                  ? 'Buscar bairro ou município...'
                  : 'Buscar veículo por placa, modelo ou tipo...'
              }
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-xl bg-white text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 font-medium"
            />
          </div>

          {/* Filters specific to ABA 1 - Rotas */}
          {activeTab === 'rotas' && (
            <>
              <div className="md:col-span-2">
                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white text-slate-700 font-semibold focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  <option value="TODOS">Status: Todos</option>
                  <option value="Ativa">Ativa</option>
                  <option value="Inativa">Inativa</option>
                </select>
              </div>

              <div className="md:col-span-2">
                <select
                  value={filterSentido}
                  onChange={(e) => setFilterSentido(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white text-slate-700 font-semibold focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  <option value="TODOS">Sentido: Todos</option>
                  <option value="Ida">Ida</option>
                  <option value="Volta">Volta</option>
                  <option value="Ida e Volta">Ida e Volta</option>
                </select>
              </div>

              <div className="md:col-span-3">
                <select
                  value={filterOrgao}
                  onChange={(e) => setFilterOrgao(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white text-slate-700 font-semibold focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  <option value="TODOS">Órgão: Todos</option>
                  <option value="Prefeitura Municipal">Prefeitura Municipal</option>
                  <option value="Estado">Estado</option>
                  <option value="Terceirizado">Terceirizado</option>
                </select>
              </div>
            </>
          )}

          {/* Filters specific to ABA 2 - Bairros */}
          {activeTab === 'bairros' && (
            <div className="md:col-span-4">
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white text-slate-700 font-semibold focus:outline-none focus:ring-2 focus:ring-sky-500"
              >
                <option value="TODOS">Atendimento: Todos</option>
                <option value="SIM">Possui Transporte</option>
                <option value="NAO">Não Possui Transporte</option>
              </select>
            </div>
          )}

          {/* Filters specific to ABA 3 - Veículos */}
          {activeTab === 'veiculos' && (
            <div className="md:col-span-4">
              <select
                value={filterOrgao}
                onChange={(e) => setFilterOrgao(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white text-slate-700 font-semibold focus:outline-none focus:ring-2 focus:ring-sky-500"
              >
                <option value="TODOS">Órgão Responsável: Todos</option>
                <option value="Prefeitura Municipal">Prefeitura Municipal</option>
                <option value="Estado">Estado</option>
                <option value="Terceirizado">Terceirizado</option>
              </select>
            </div>
          )}
        </div>
      </div>

      {/* ABA 1: ROTAS TABLE */}
      {activeTab === 'rotas' && (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-black text-slate-600 uppercase tracking-wider">
                  <th className="py-3 px-4">Código</th>
                  <th className="py-3 px-4">Nome da Rota</th>
                  <th className="py-3 px-4">Veículo Vinculado</th>
                  <th className="py-3 px-4">Sentido</th>
                  <th className="py-3 px-4">Bairros Atendidos</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
                {filteredRotas.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400 font-medium">
                      Nenhuma rota encontrada para os filtros selecionados.
                    </td>
                  </tr>
                ) : (
                  filteredRotas.map((rota) => {
                    const veic = rota.veiculo;
                    return (
                      <tr key={rota.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 font-mono font-bold text-sky-700">
                          {rota.codigo}
                        </td>
                        <td className="py-3 px-4 font-bold text-slate-800">
                          {rota.nome}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-800">
                            {veic.tipo} - {veic.placa}
                          </div>
                          <div className="text-[10px] text-slate-500 font-medium">
                            {veic.marca} {veic.modelo} ({veic.capacidade} pass. • {veic.orgaoResponsavel})
                          </div>
                        </td>
                        <td className="py-3 px-4 font-semibold">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-100 text-slate-700">
                            <ArrowRightLeft className="w-3 h-3 mr-1 text-slate-500" />
                            {rota.sentido}
                          </span>
                        </td>
                        <td className="py-3 px-4 max-w-xs">
                          <div className="flex flex-wrap gap-1">
                            {rota.bairrosNomes && rota.bairrosNomes.length > 0 ? (
                              rota.bairrosNomes.map((bName, idx) => (
                                <span
                                  key={idx}
                                  className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-100"
                                >
                                  {bName}
                                </span>
                              ))
                            ) : (
                              <span className="text-slate-400 italic">Nenhum bairro</span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          {rota.status === 'Ativa' ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800">
                              <CheckCircle2 className="w-3 h-3 mr-1 text-emerald-600" />
                              Ativa
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-100 text-rose-800">
                              <XCircle className="w-3 h-3 mr-1 text-rose-600" />
                              Inativa
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right space-x-1">
                          <button
                            onClick={() => setViewingRota(rota)}
                            className="p-1.5 text-slate-500 hover:text-sky-600 rounded-lg hover:bg-sky-50 cursor-pointer"
                            title="Visualizar Rota"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleOpenEditRota(rota)}
                            className="p-1.5 text-slate-500 hover:text-amber-600 rounded-lg hover:bg-amber-50 cursor-pointer"
                            title="Editar Rota"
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
                            className="p-1.5 text-slate-500 hover:text-rose-600 rounded-lg hover:bg-rose-50 cursor-pointer"
                            title="Excluir Rota"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ABA 2: BAIRROS TABLE */}
      {activeTab === 'bairros' && (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-black text-slate-600 uppercase tracking-wider">
                  <th className="py-3 px-4">Bairro / Comunidade</th>
                  <th className="py-3 px-4">Município</th>
                  <th className="py-3 px-4">Possui Transporte</th>
                  <th className="py-3 px-4">Rotas Vinculadas</th>
                  <th className="py-3 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
                {filteredBairros.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400 font-medium">
                      Nenhum bairro encontrado para a busca.
                    </td>
                  </tr>
                ) : (
                  filteredBairros.map((bairro) => {
                    // Find rotas linked to this bairro
                    const linkedRotas = currentSchoolRotas.filter((r) =>
                      r.bairrosIds?.includes(bairro.id)
                    );

                    return (
                      <tr key={bairro.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 font-bold text-slate-800">
                          {bairro.nome}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-600">
                          {bairro.municipio} {bairro.uf ? `/${bairro.uf}` : ''}
                        </td>
                        <td className="py-3 px-4">
                          {bairro.possuiTransporte ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800">
                              <Check className="w-3 h-3 mr-1 text-emerald-600" />
                              Sim
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-100 text-slate-600">
                              Não
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap gap-1">
                            {linkedRotas.length > 0 ? (
                              linkedRotas.map((r) => (
                                <span
                                  key={r.id}
                                  className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-sky-100 text-sky-800 border border-sky-200"
                                >
                                  Rota {r.codigo} - {r.nome}
                                </span>
                              ))
                            ) : (
                              <span className="text-slate-400 italic">Nenhuma rota</span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right space-x-1">
                          <button
                            onClick={() => handleOpenEditBairro(bairro)}
                            className="p-1.5 text-slate-500 hover:text-amber-600 rounded-lg hover:bg-amber-50 cursor-pointer"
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
                            className="p-1.5 text-slate-500 hover:text-rose-600 rounded-lg hover:bg-rose-50 cursor-pointer"
                            title="Excluir Bairro"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ABA 3: VEÍCULOS TABLE */}
      {activeTab === 'veiculos' && (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-black text-slate-600 uppercase tracking-wider">
                  <th className="py-3 px-4">Veículo / Modelo</th>
                  <th className="py-3 px-4">Placa</th>
                  <th className="py-3 px-4">Tipo</th>
                  <th className="py-3 px-4">Capacidade</th>
                  <th className="py-3 px-4">Órgão Responsável</th>
                  <th className="py-3 px-4">Rotas Associadas</th>
                  <th className="py-3 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
                {filteredVeiculos.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400 font-medium">
                      Nenhum veículo encontrado para a busca.
                    </td>
                  </tr>
                ) : (
                  filteredVeiculos.map((veic) => {
                    // Find rotas using this vehicle
                    const rotasDoVeiculo = currentSchoolRotas.filter(
                      (r) => r.veiculo.id === veic.id || r.veiculo.placa === veic.placa
                    );

                    return (
                      <tr key={veic.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 font-bold text-slate-800">
                          <div>{veic.marca ? `${veic.marca} ${veic.modelo || ''}` : veic.tipo}</div>
                          {veic.cor && (
                            <div className="text-[10px] text-slate-500 font-medium">
                              Cor: {veic.cor} • Ano: {veic.ano || '-'}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono font-extrabold text-slate-800">
                          {veic.placa}
                        </td>
                        <td className="py-3 px-4 font-semibold text-slate-700">
                          {veic.tipo}
                        </td>
                        <td className="py-3 px-4 font-bold text-slate-800">
                          {veic.capacidade} passageiros
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-700">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                            {veic.orgaoResponsavel}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap gap-1">
                            {rotasDoVeiculo.length > 0 ? (
                              rotasDoVeiculo.map((r) => (
                                <span
                                  key={r.id}
                                  className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-sky-100 text-sky-800 border border-sky-200"
                                >
                                  {r.codigo} - {r.nome}
                                </span>
                              ))
                            ) : (
                              <span className="text-slate-400 italic">Nenhuma rota</span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right space-x-1">
                          <button
                            onClick={() => handleOpenEditVeiculo(veic)}
                            className="p-1.5 text-slate-500 hover:text-amber-600 rounded-lg hover:bg-amber-50 cursor-pointer"
                            title="Editar Veículo"
                          >
                            <Edit className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() =>
                              setDeleteTarget({
                                type: 'veiculo',
                                id: veic.id,
                                title: `${veic.tipo} (${veic.placa})`,
                              })
                            }
                            className="p-1.5 text-slate-500 hover:text-rose-600 rounded-lg hover:bg-rose-50 cursor-pointer"
                            title="Excluir Veículo"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL: NOVA / EDITAR ROTA */}
      {isRotaModalOpen && (
        <div className="fixed inset-0 z-50 bg-sky-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-2xl max-h-[90vh] flex flex-col animate-scale-up">
            <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between bg-slate-50 rounded-t-2xl">
              <div className="flex items-center space-x-2">
                <Navigation className="w-5 h-5 text-sky-600" />
                <h3 className="text-base font-black text-slate-800">
                  {editingRota ? `Editar Rota ${editingRota.codigo}` : 'Cadastrar Nova Rota de Transporte'}
                </h3>
              </div>
              <button
                onClick={() => setIsRotaModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-200/60"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveRota} className="p-5 overflow-y-auto space-y-5 flex-1">
              {/* Identificação */}
              <div className="space-y-3">
                <span className="text-xs font-black text-sky-800 uppercase tracking-wider block border-b border-slate-200 pb-1">
                  1 – Identificação da Rota
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Código da Rota *
                    </label>
                    <input
                      type="text"
                      required
                      value={rotaForm.codigo}
                      onChange={(e) => setRotaForm({ ...rotaForm, codigo: e.target.value })}
                      placeholder="Ex: 001"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono font-bold text-slate-800 focus:ring-2 focus:ring-sky-500"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Nome da Rota *
                    </label>
                    <input
                      type="text"
                      required
                      value={rotaForm.nome}
                      onChange={(e) => setRotaForm({ ...rotaForm, nome: e.target.value })}
                      placeholder="Ex: Zona Rural Norte"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-medium text-slate-800 focus:ring-2 focus:ring-sky-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Sentido do Transporte *
                    </label>
                    <div className="flex items-center space-x-3 pt-1">
                      {['Ida', 'Volta', 'Ida e Volta'].map((s) => (
                        <label key={s} className="inline-flex items-center space-x-1.5 cursor-pointer text-xs font-medium text-slate-700">
                          <input
                            type="radio"
                            name="sentidoOption"
                            checked={rotaForm.sentido === s}
                            onChange={() => setRotaForm({ ...rotaForm, sentido: s as any })}
                            className="h-4 w-4 text-sky-600 focus:ring-sky-500"
                          />
                          <span>{s}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Status da Rota
                    </label>
                    <select
                      value={rotaForm.status}
                      onChange={(e) => setRotaForm({ ...rotaForm, status: e.target.value as any })}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-semibold text-slate-800"
                    >
                      <option value="Ativa">Ativa</option>
                      <option value="Inativa">Inativa</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Veículo Vinculado */}
              <div className="space-y-3">
                <span className="text-xs font-black text-sky-800 uppercase tracking-wider block border-b border-slate-200 pb-1">
                  2 – Veículo Vinculado à Rota
                </span>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Selecione um Veículo Cadastrado ou Preencha
                  </label>
                  <select
                    value={rotaForm.veiculoId}
                    onChange={(e) => {
                      const vId = e.target.value;
                      const selected = currentSchoolVeiculos.find((v) => v.id === vId);
                      if (selected) {
                        setRotaForm({
                          ...rotaForm,
                          veiculoId: vId,
                          inlineTipo: selected.tipo,
                          inlinePlaca: selected.placa,
                          inlineCor: selected.cor || '',
                          inlineMarca: selected.marca || '',
                          inlineModelo: selected.modelo || '',
                          inlineAno: selected.ano || 2022,
                          inlineCapacidade: selected.capacidade || 40,
                          inlineOrgao: selected.orgaoResponsavel || 'Prefeitura Municipal',
                        });
                      } else {
                        setRotaForm({ ...rotaForm, veiculoId: '' });
                      }
                    }}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-semibold text-slate-800"
                  >
                    <option value="">-- Usar Veículo Existente ou Novo --</option>
                    {currentSchoolVeiculos.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.tipo} ({v.placa}) - {v.marca} {v.modelo} [{v.capacidade} pass. • {v.orgaoResponsavel}]
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-0.5">Tipo</label>
                    <select
                      value={rotaForm.inlineTipo}
                      onChange={(e) => setRotaForm({ ...rotaForm, inlineTipo: e.target.value })}
                      className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white font-medium"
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
                    <label className="block text-[11px] font-bold text-slate-700 mb-0.5">Placa</label>
                    <input
                      type="text"
                      placeholder="ABC-1234"
                      value={rotaForm.inlinePlaca}
                      onChange={(e) => setRotaForm({ ...rotaForm, inlinePlaca: e.target.value.toUpperCase() })}
                      className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white font-mono uppercase font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-0.5">Marca</label>
                    <input
                      type="text"
                      placeholder="Ex: Mercedes"
                      value={rotaForm.inlineMarca}
                      onChange={(e) => setRotaForm({ ...rotaForm, inlineMarca: e.target.value })}
                      className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-0.5">Modelo</label>
                    <input
                      type="text"
                      placeholder="Ex: OF-1519"
                      value={rotaForm.inlineModelo}
                      onChange={(e) => setRotaForm({ ...rotaForm, inlineModelo: e.target.value })}
                      className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-0.5">Capacidade</label>
                    <input
                      type="number"
                      value={rotaForm.inlineCapacidade}
                      onChange={(e) => setRotaForm({ ...rotaForm, inlineCapacidade: Number(e.target.value) })}
                      className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-0.5">Órgão Responsável</label>
                    <select
                      value={rotaForm.inlineOrgao}
                      onChange={(e) => setRotaForm({ ...rotaForm, inlineOrgao: e.target.value })}
                      className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white font-medium"
                    >
                      <option value="Prefeitura Municipal">Prefeitura Municipal</option>
                      <option value="Estado">Estado</option>
                      <option value="Terceirizado">Terceirizado</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Bairros / Áreas atendidas (REGRA: Somente bairros previamente cadastrados) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-slate-200 pb-1">
                  <span className="text-xs font-black text-sky-800 uppercase tracking-wider">
                    3 – Bairros / Comunidades Atendidas *
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      handleOpenNewBairro();
                    }}
                    className="text-[11px] font-bold text-sky-600 hover:text-sky-800 underline cursor-pointer"
                  >
                    + Cadastrar Novo Bairro
                  </button>
                </div>

                <p className="text-[11px] text-slate-500 font-medium">
                  Selecione quais bairros já cadastrados nesta escola fazem parte desta rota:
                </p>

                {currentSchoolBairros.length === 0 ? (
                  <div className="p-4 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-800 font-medium">
                    Nenhum bairro cadastrado. Por favor, cadastre ao menos um bairro antes de vincular à rota.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200 max-h-40 overflow-y-auto">
                    {currentSchoolBairros.map((b) => {
                      const isChecked = rotaForm.bairrosIds.includes(b.id);
                      return (
                        <label
                          key={b.id}
                          className="flex items-center space-x-2 p-1.5 rounded-lg hover:bg-slate-200/60 cursor-pointer text-xs font-medium text-slate-800"
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              const newIds = e.target.checked
                                ? [...rotaForm.bairrosIds, b.id]
                                : rotaForm.bairrosIds.filter((id) => id !== b.id);
                              setRotaForm({ ...rotaForm, bairrosIds: newIds });
                            }}
                            className="h-4 w-4 text-sky-600 rounded border-slate-300 focus:ring-sky-500"
                          />
                          <span className="truncate">{b.nome} ({b.municipio})</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Observações */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Observações / Itinerário Detalhado
                </label>
                <textarea
                  rows={2}
                  value={rotaForm.observacoes}
                  onChange={(e) => setRotaForm({ ...rotaForm, observacoes: e.target.value })}
                  placeholder="Ex: Ponto de encontro na praça principal..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg text-slate-800 font-medium focus:ring-2 focus:ring-sky-500"
                />
              </div>

              {/* Form Buttons */}
              <div className="pt-3 border-t border-slate-200 flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setIsRotaModalOpen(false)}
                  className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-extrabold transition-all shadow-xs cursor-pointer"
                >
                  {editingRota ? 'Salvar Alterações' : 'Cadastrar Rota'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: VISUALIZAR ROTA */}
      {viewingRota && (
        <div className="fixed inset-0 z-50 bg-sky-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg p-5 space-y-4 animate-scale-up">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center space-x-2">
                <Navigation className="w-5 h-5 text-sky-600" />
                <h3 className="text-base font-black text-slate-800">
                  Rota {viewingRota.codigo} – {viewingRota.nome}
                </h3>
              </div>
              <button
                onClick={() => setViewingRota(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-200/60"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-700">
              <div className="grid grid-cols-2 gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200">
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Sentido</span>
                  <span className="font-extrabold text-slate-800">{viewingRota.sentido}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Status</span>
                  <span className="font-extrabold text-emerald-700">{viewingRota.status}</span>
                </div>
              </div>

              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-1">
                <span className="text-[10px] font-bold text-slate-400 uppercase block">Veículo Vinculado</span>
                <p className="font-bold text-slate-800">
                  {viewingRota.veiculo.tipo} – Placa {viewingRota.veiculo.placa}
                </p>
                <p className="text-[11px] text-slate-600">
                  {viewingRota.veiculo.marca} {viewingRota.veiculo.modelo} ({viewingRota.veiculo.capacidade} passageiros)
                </p>
                <p className="text-[10px] text-amber-700 font-bold">
                  Órgão: {viewingRota.veiculo.orgaoResponsavel}
                </p>
              </div>

              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-1">
                <span className="text-[10px] font-bold text-slate-400 uppercase block">Regiões / Bairros Atendidos</span>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {viewingRota.bairrosNomes?.map((bName, idx) => (
                    <span
                      key={idx}
                      className="px-2.5 py-1 rounded-lg text-xs font-bold bg-sky-100 text-sky-800 border border-sky-200"
                    >
                      {bName}
                    </span>
                  ))}
                </div>
              </div>

              {viewingRota.observacoes && (
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block mb-1">Observações</span>
                  <p className="text-slate-700 font-medium">{viewingRota.observacoes}</p>
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-slate-200 flex justify-end">
              <button
                onClick={() => setViewingRota(null)}
                className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: NOVO / EDITAR BAIRRO */}
      {isBairroModalOpen && (
        <div className="fixed inset-0 z-50 bg-sky-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md p-5 space-y-4 animate-scale-up">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center space-x-2">
                <MapPin className="w-5 h-5 text-sky-600" />
                <h3 className="text-base font-black text-slate-800">
                  {editingBairro ? 'Editar Bairro / Comunidade' : 'Cadastrar Bairro ou Comunidade'}
                </h3>
              </div>
              <button
                onClick={() => setIsBairroModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-200/60"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveBairro} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nome do Bairro / Comunidade *
                </label>
                <input
                  type="text"
                  required
                  value={bairroForm.nome}
                  onChange={(e) => setBairroForm({ ...bairroForm, nome: e.target.value })}
                  placeholder="Ex: Comunidade São José"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-bold text-slate-800 focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Município *
                </label>
                <input
                  type="text"
                  required
                  value={bairroForm.municipio}
                  onChange={(e) => setBairroForm({ ...bairroForm, municipio: e.target.value })}
                  placeholder="Ex: São Romão"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-medium text-slate-800 focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Possui atendimento de transporte escolar?
                </label>
                <select
                  value={bairroForm.possuiTransporte ? 'Sim' : 'Não'}
                  onChange={(e) =>
                    setBairroForm({ ...bairroForm, possuiTransporte: e.target.value === 'Sim' })
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-semibold text-slate-800"
                >
                  <option value="Sim">Sim</option>
                  <option value="Não">Não</option>
                </select>
              </div>

              <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200 text-[11px] text-slate-500 flex items-center space-x-2">
                <Building2 className="w-4 h-4 text-sky-600 shrink-0" />
                <span>
                  Vínculo automático com a escola: <strong>{activeSchool.name}</strong> (escola_id: {activeSchool.id})
                </span>
              </div>

              <div className="pt-2 border-t border-slate-200 flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setIsBairroModalOpen(false)}
                  className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-extrabold transition-all shadow-xs cursor-pointer"
                >
                  {editingBairro ? 'Salvar Alterações' : 'Cadastrar Bairro'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: NOVO / EDITAR VEÍCULO */}
      {isVeiculoModalOpen && (
        <div className="fixed inset-0 z-50 bg-sky-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg p-5 space-y-4 animate-scale-up">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center space-x-2">
                <Truck className="w-5 h-5 text-sky-600" />
                <h3 className="text-base font-black text-slate-800">
                  {editingVeiculo ? 'Editar Veículo' : 'Cadastrar Novo Veículo'}
                </h3>
              </div>
              <button
                onClick={() => setIsVeiculoModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-200/60"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveVeiculo} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Tipo *</label>
                  <select
                    value={veiculoForm.tipo}
                    onChange={(e) => setVeiculoForm({ ...veiculoForm, tipo: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-medium text-slate-800"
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
                  <label className="block text-xs font-bold text-slate-700 mb-1">Placa *</label>
                  <input
                    type="text"
                    required
                    placeholder="ABC-1234"
                    value={veiculoForm.placa}
                    onChange={(e) => setVeiculoForm({ ...veiculoForm, placa: e.target.value.toUpperCase() })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono font-extrabold uppercase text-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Marca</label>
                  <input
                    type="text"
                    placeholder="Ex: Mercedes"
                    value={veiculoForm.marca}
                    onChange={(e) => setVeiculoForm({ ...veiculoForm, marca: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Modelo</label>
                  <input
                    type="text"
                    placeholder="Ex: Sprinter"
                    value={veiculoForm.modelo}
                    onChange={(e) => setVeiculoForm({ ...veiculoForm, modelo: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Ano</label>
                  <input
                    type="number"
                    value={veiculoForm.ano}
                    onChange={(e) => setVeiculoForm({ ...veiculoForm, ano: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg text-slate-800 font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Capacidade (Passageiros)</label>
                  <input
                    type="number"
                    value={veiculoForm.capacidade}
                    onChange={(e) => setVeiculoForm({ ...veiculoForm, capacidade: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg text-slate-800 font-bold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Órgão Responsável</label>
                  <select
                    value={veiculoForm.orgaoResponsavel}
                    onChange={(e) => setVeiculoForm({ ...veiculoForm, orgaoResponsavel: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-medium text-slate-800"
                  >
                    <option value="Prefeitura Municipal">Prefeitura Municipal</option>
                    <option value="Estado">Estado</option>
                    <option value="Terceirizado">Terceirizado</option>
                  </select>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setIsVeiculoModalOpen(false)}
                  className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-extrabold transition-all shadow-xs cursor-pointer"
                >
                  {editingVeiculo ? 'Salvar Alterações' : 'Cadastrar Veículo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CONFIRMATION MODAL FOR DELETIONS */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-sky-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-sm p-5 space-y-4 animate-scale-up text-center">
            <div className="w-12 h-12 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-800">Confirmar Exclusão</h3>
              <p className="text-xs text-slate-500 font-medium mt-1">
                Deseja realmente remover{' '}
                <strong className="text-slate-800">{deleteTarget.title}</strong>? Esta ação não poderá ser desfeita.
              </p>
            </div>
            <div className="flex items-center justify-center space-x-2 pt-2">
              <button
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={handleConfirmDelete}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-extrabold transition-all shadow-xs cursor-pointer"
              >
                Excluir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
