import React, { useState, useMemo, useEffect } from 'react';
import type { Asset, Portfolio, ClosedOperation } from './utils/dashboardUtils';
import {
    TrendingUp,
    Briefcase,
    Plus,
    X,
    Sparkles,
    Upload,
    CheckCircle2,
    Menu,
    BadgeDollarSign
} from 'lucide-react';

import { EmptyPortfolio } from './components/EmptyPortfolio';
import { PortfolioTable } from './components/PortfolioTable';
import { AssetAllocationChart } from './components/AssetAllocationChart';
import { PortfolioAnalytics } from './components/PortfolioAnalytics';
import { ResultsView } from './components/ResultsView';
import { HowItWorksModal } from './components/HowItWorksModal';
import { TABS, B3_INSTITUTIONS, COLORS, CATEGORIES } from './utils/dashboardUtils';
import { assetValue } from './utils/portfolioMath';
import { EMPTY_ANALYSIS, type AllocationTargets, type AnalysisData, type AssetMetadata } from './utils/portfolioAnalysis';

import axios from 'axios';
import { Sidebar } from './components/Sidebar';

const portfolioDataInitial = { ativos: {}, totais: {} };
const B3Importer = React.lazy(() => import('./components/B3Importer').then(module => ({ default: module.B3Importer })));
const MercadoHoje = React.lazy(() => import('./components/MercadoHoje').then(module => ({ default: module.MercadoHoje })));
const AIChat = React.lazy(() => import('./components/AIChat').then(module => ({ default: module.AIChat })));

const Modal = ({ isOpen, onClose, title, children }: { isOpen: boolean, onClose: () => void, title: string, children: React.ReactNode }) => {
    useEffect(() => {
        if (!isOpen) return;
        const closeOnEscape = (event: KeyboardEvent) => {
            if (event.key === 'Escape') onClose();
        };
        document.addEventListener('keydown', closeOnEscape);
        return () => document.removeEventListener('keydown', closeOnEscape);
    }, [isOpen, onClose]);

    if (!isOpen) return null;
    return (
        <div className="modal-backdrop animate-fade-in">
            <div className="modal-card" role="dialog" aria-modal="true" aria-label={title}>
                <div className="modal-card__header">
                    <h2>{title}</h2>
                    <button type="button" className="icon-button" onClick={onClose} aria-label="Fechar janela">
                        <X size={20} aria-hidden="true" />
                    </button>
                </div>
                {children}
            </div>
        </div>
    );
};

const Dashboard = () => {
    const [activeTab, setActiveTab] = useState('acoes');
    const [analysisView, setAnalysisView] = useState<'overview' | 'allocation' | 'risks' | 'assets' | 'simulator'>('overview');
    const [analysisData, setAnalysisData] = useState<AnalysisData>(EMPTY_ANALYSIS);
    const [portfolio, setPortfolio] = useState<Portfolio>(portfolioDataInitial as unknown as Portfolio);
    const [isAppLoading, setIsAppLoading] = useState(true);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isImportModalOpen, setIsImportModalOpen] = useState(false);
    const [isHowItWorksOpen, setIsHowItWorksOpen] = useState(false);
    const [showAIChat, setShowAIChat] = useState(false);
    const [chatOpened, setChatOpened] = useState(false);
    const [editingAsset, setEditingAsset] = useState<{ category: string, index: number, asset: Asset } | null>(null);
    const [isSaving, setIsSaving] = useState(false);
    const [sidebarView, setSidebarView] = useState('carteira');
    const [isSidebarOpen, setIsSidebarOpen] = useState(() => window.innerWidth > 900);
    const [notice, setNotice] = useState<string | null>(null);
    const [closedOperations, setClosedOperations] = useState<ClosedOperation[]>([]);
    const [resultsLoading, setResultsLoading] = useState(false);
    const [closingAsset, setClosingAsset] = useState<Asset | null>(null);
    const [closePrice, setClosePrice] = useState(0);
    const [closeFees, setCloseFees] = useState(0);
    const [closeDate, setCloseDate] = useState(() => {
        const now = new Date();
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    });
    const [closeError, setCloseError] = useState('');

    useEffect(() => {
        if (!localStorage.getItem('hasSeenTutorial')) {
            setIsHowItWorksOpen(true);
            localStorage.setItem('hasSeenTutorial', 'true');
        }
    }, []);

    // Multi-Portfolio State
    const [portfolioGroups, setPortfolioGroups] = useState<any[]>([]);
    const [selectedPortfolioId, setSelectedPortfolioId] = useState<number | null>(null);
    const [isCreatingPortfolio, setIsCreatingPortfolio] = useState(false);
    const [newPortfolioName, setNewPortfolioName] = useState('');

    const initialAssetState = {
        ticker: '',
        Quantidade: 0,
        precoUnitario: 0,
        "Valor Atualizado": 0,
        Instituição: '',
        indexador: 'Indeterminado',
        Emissor: '',
        vencimento: '',
        taxa: ''
    };
    const [newAsset, setNewAsset] = useState<Asset>(initialAssetState);
    const [averagePriceConfirmed, setAveragePriceConfirmed] = useState(false);
    const [selectedCategory, setSelectedCategory] = useState('acoes');
    const [quoteState, setQuoteState] = useState<{
        status: 'idle' | 'loading' | 'success' | 'error';
        message?: string;
        lastUpdate?: string;
    }>({ status: 'idle' });

    const isAutomaticQuoteCategory = ['acoes_internacionais', 'bonds', 'etfs_internacional'].includes(selectedCategory);

    React.useEffect(() => {
        if (!isModalOpen || !isAutomaticQuoteCategory) {
            setQuoteState({ status: 'idle' });
            return;
        }

        const ticker = newAsset.ticker.trim().toUpperCase();
        if (!ticker) {
            setQuoteState({ status: 'idle' });
            return;
        }

        let cancelled = false;
        setQuoteState({ status: 'loading', message: 'Buscando cotação…' });

        const timeoutId = window.setTimeout(async () => {
            try {
                const response = await axios.get(`/api/market/price/${encodeURIComponent(ticker)}`);
                if (cancelled) return;

                const rawPrice = Number(response.data?.price);
                if (!Number.isFinite(rawPrice) || rawPrice <= 0) throw new Error('Invalid quote');
                const price = Math.round(rawPrice * 100) / 100;

                setQuoteState({
                    status: 'success',
                    message: `Cotação atual: ${price.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}. Informe abaixo o seu preço médio de compra.`,
                    lastUpdate: response.data?.lastUpdate
                });
            } catch (error: any) {
                if (cancelled) return;
                setQuoteState({
                    status: 'error',
                    message: `${error?.response?.data?.error || 'Não foi possível encontrar esse ticker.'} Informe o seu preço médio manualmente.`
                });
            }
        }, 550);

        return () => {
            cancelled = true;
            window.clearTimeout(timeoutId);
        };
    }, [isModalOpen, isAutomaticQuoteCategory, newAsset.ticker]);

    React.useEffect(() => {
        const fetchInitialData = async () => {
            try {
                // 1. Fetch Groups first
                const groupsRes = await axios.get('/api/portfolio/groups');
                setPortfolioGroups(groupsRes.data);
                if (groupsRes.data.length > 0) {
                    setSelectedPortfolioId(current => current || groupsRes.data[0].id);
                }
            } catch (error) {
                console.error("Error fetching portfolio groups:", error);
            }
        };
        fetchInitialData();
    }, []);

    React.useEffect(() => {
        if (!selectedPortfolioId) return;

        const fetchData = async () => {
            setIsAppLoading(true);
            try {
                const portRes = await axios.get('/api/portfolio', { params: { portfolioId: selectedPortfolioId } });
                setPortfolio(portRes.data);
                try {
                    const analysisRes = await axios.get('/api/portfolio/analysis', { params: { portfolioId: selectedPortfolioId } });
                    setAnalysisData(analysisRes.data);
                } catch (analysisError) {
                    console.error('Failed to load portfolio analysis', analysisError);
                    setAnalysisData(EMPTY_ANALYSIS);
                }
            } catch (error: any) {
                console.error("Error fetching portfolio:", error);
            } finally {
                setIsAppLoading(false);
            }
        };
        fetchData();
    }, [selectedPortfolioId]);

    const fetchResults = async () => {
        setResultsLoading(true);
        try {
            const response = await axios.get<ClosedOperation[]>('/api/portfolio/results');
            setClosedOperations(response.data);
        } catch {
            setNotice('Não foi possível carregar os resultados.');
        } finally {
            setResultsLoading(false);
        }
    };

    useEffect(() => {
        if (sidebarView === 'resultados') void fetchResults();
    }, [sidebarView]);

    const openCloseModal = (asset: Asset) => {
        setClosingAsset(asset);
        setClosePrice(asset.precoAtual || 0);
        setCloseFees(0);
        setCloseError('');
    };

    const handleCloseOperation = async (event: React.FormEvent) => {
        event.preventDefault();
        if (!closingAsset?.id || isSaving) return;
        setIsSaving(true);
        setCloseError('');
        try {
            await axios.post(`/api/portfolio/asset/${closingAsset.id}/close`, {
                salePrice: closePrice, fees: closeFees, closedAt: closeDate
            });
            const response = await axios.get('/api/portfolio', { params: { portfolioId: selectedPortfolioId } });
            setPortfolio(response.data);
            setClosingAsset(null);
            setNotice('Operação fechada e guardada em Resultados.');
            void fetchResults();
        } catch (error: any) {
            setCloseError(error?.response?.data?.error || 'Não foi possível fechar a operação.');
        } finally {
            setIsSaving(false);
        }
    };

    const saveAsset = async (asset: Asset, id?: number) => {
        setIsSaving(true);
        try {
            let response;
            if (id) {
                response = await axios.put(`/api/portfolio/asset/${id}`, { ...asset, portfolioId: selectedPortfolioId });
            } else {
                response = await axios.post('/api/portfolio/asset', { ...asset, portfolioId: selectedPortfolioId });
            }

            if (response.data && response.data.dashboard) {
                setPortfolio(response.data.dashboard);
            }
            setIsModalOpen(false);
            setEditingAsset(null);
            setNewAsset(initialAssetState);
            setAveragePriceConfirmed(false);
        } catch (error) {
            console.error("Failed to save asset", error);
            alert("Erro ao salvar ativo.");
        } finally {
            setIsSaving(false);
        }
    };

    const handleBatchImport = async (assets: Asset[]) => {
        setIsSaving(true);
        try {
            const res = await axios.post('/api/portfolio/bulk', { assets, portfolioId: selectedPortfolioId });
            if (res.data && res.data.dashboard) {
                setPortfolio(res.data.dashboard);
            }
            setIsImportModalOpen(false);
            setNotice(`${assets.length} ativos importados com sucesso.`);
            window.setTimeout(() => setNotice(null), 4500);
        } catch (err) {
            console.error("Batch import failed", err);
            throw err;
        } finally {
            setIsSaving(false);
        }
    };

    const handleDelete = async (category: string, index: number) => {
        if (!window.confirm("Deseja realmente excluir este ativo?")) return;
        const assetToDelete = portfolio.ativos[category]?.[index];
        if (!assetToDelete || !assetToDelete.id) return;

        try {
            const response = await axios.delete(`/api/portfolio/asset/${assetToDelete.id}`, { params: { portfolioId: selectedPortfolioId } });
            if (response.data && response.data.dashboard) {
                setPortfolio(response.data.dashboard);
            }
        } catch (error) {
            console.error("Failed to delete asset", error);
        }
    };

    const handleCreatePortfolio = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!newPortfolioName.trim()) return;
        try {
            const res = await axios.post('/api/portfolio/groups', { name: newPortfolioName });
            setPortfolioGroups([...portfolioGroups, res.data]);
            setSelectedPortfolioId(res.data.id);
            setNewPortfolioName('');
            setIsCreatingPortfolio(false);
        } catch (error) {
            alert('Erro ao criar carteira.');
        }
    };

    const handleDeletePortfolio = async () => {
        if (portfolioGroups.length <= 1) return alert('Você deve ter pelo menos uma carteira.');
        if (!window.confirm('Tem certeza que deseja excluir esta carteira e TODOS os seus ativos?')) return;
        try {
            await axios.delete(`/api/portfolio/groups/${selectedPortfolioId}`);
            const remaining = portfolioGroups.filter(g => g.id !== selectedPortfolioId);
            setPortfolioGroups(remaining);
            setSelectedPortfolioId(remaining[0].id);
        } catch (error: any) {
            alert(error.response?.data?.error || 'Erro ao excluir carteira.');
        }
    };

    const handleSaveAsset = (e: React.FormEvent) => {
        e.preventDefault();
        if (!['renda_fixa', 'tesouro', 'coe', 'caixa', 'imoveis'].includes(selectedCategory) && (editingAsset?.asset.source !== 'b3' || averagePriceConfirmed) && !newAsset.precoUnitario) {
            setQuoteState({
                status: 'error',
                message: 'Informe o preço médio de compra para adicionar este ativo.'
            });
            return;
        }
        const valueBasedCategories = ['renda_fixa', 'tesouro', 'coe', 'caixa', 'imoveis'];
        const assetToSave = {
            ...newAsset,
            category: selectedCategory,
            precoUnitario: valueBasedCategories.includes(selectedCategory) ? 1 : newAsset.precoUnitario,
            confirmAveragePrice: editingAsset?.asset.source === 'b3' ? averagePriceConfirmed : true
        };
        if (!['renda_fixa', 'tesouro', 'coe'].includes(selectedCategory)) {
            delete assetToSave.indexador;
        }
        if (editingAsset && editingAsset.asset.id) {
            saveAsset(assetToSave, editingAsset.asset.id);
        } else {
            saveAsset(assetToSave);
        }
    };

    const openAddModal = () => {
        setEditingAsset(null);
        setNewAsset(initialAssetState);
        setAveragePriceConfirmed(false);
        setSelectedCategory(analysisView === 'assets' ? activeTab : 'acoes');

        setIsModalOpen(true);
    };

    const openEditModal = (category: string, index: number, asset: Asset) => {
        setEditingAsset({ category, index, asset });
        setNewAsset({ ...asset, precoUnitario: asset.costConfirmed ? asset.precoUnitario : undefined });
        setAveragePriceConfirmed(Boolean(asset.costConfirmed));
        setSelectedCategory(category);
        setIsModalOpen(true);
    };

    const { totalValue, caixaTotal } = useMemo(() => {
        let invested = 0;
        let cash = 0;
        Object.entries(portfolio.ativos).forEach(([category, positions]) => {
            const value = (positions || []).reduce((sum, asset) => sum + assetValue(asset), 0);
            if (category === 'caixa') cash += value;
            else invested += value;
        });
        return { totalValue: invested, caixaTotal: cash };
    }, [portfolio]);

    const saveAnalysisSettings = async (targets: AllocationTargets | null, assetMetadata: AssetMetadata) => {
        const response = await axios.put('/api/portfolio/analysis/settings', { portfolioId: selectedPortfolioId, targets, assetMetadata });
        setAnalysisData(current => ({ ...current, targets: response.data.targets, assetMetadata: response.data.assetMetadata }));
    };
    const getTabData = () => {
        // Categories that should show indexer distribution instead of ticker distribution
        if (['renda_fixa', 'tesouro', 'coe'].includes(activeTab)) {
            const assets = portfolio.ativos[activeTab] || [];
            const idxs: { [key: string]: number } = {};
            assets.forEach(a => {
                const idx = a["indexador"] || "Indeterminado";
                idxs[idx] = (idxs[idx] || 0) + assetValue(a);
            });
            return Object.entries(idxs).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
        }
        const byTicker = new Map<string, number>();
        (portfolio.ativos[activeTab] || []).forEach(a => {
            byTicker.set(a.ticker, (byTicker.get(a.ticker) || 0) + assetValue(a));
        });
        return [...byTicker.entries()].map(([name, value]) => ({ name, value }));
    };
    const viewMeta = sidebarView === 'resultados'
        ? { title: 'Resultados', subtitle: 'Operações fechadas e dividendos recebidos' }
        : sidebarView === 'mercado'
            ? { title: 'Mercado', subtitle: 'Cotações e contexto para os seus ativos' }
            : { title: 'Minha Carteira', subtitle: 'Posições e distribuição do patrimônio' };

    return (
        <div className="dashboard-shell">
            <a className="skip-link" href="#portfolio-content">Ir para o conteúdo</a>
            <style>{`
                .table-row-hover:hover { background: rgba(255, 255, 255, 0.05) !important; transform: translateY(-2px); }
                .tab-btn-pill { background: transparent; border: none; color: var(--text-muted); padding: 0.6rem 1.2rem; border-radius: 12px; font-weight: 700; font-size: 0.85rem; cursor: pointer; display: flex; align-items: center; transition: color 0.2s, background-color 0.2s; white-space: nowrap; }
                .tab-btn-pill.active { background: rgba(56, 189, 248, 0.15); color: var(--accent-blue); }
                .tab-btn-pill:hover:not(.active) { background: rgba(255, 255, 255, 0.05); color: var(--text-main); }
                @keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
                @keyframes float { 0% { transform: translateY(0px); } 50% { transform: translateY(-5px); } 100% { transform: translateY(0px); } }
                .float-animation { animation: float 3s ease-in-out infinite; }
            `}</style>

            {/* Side Navigation */}
            <Sidebar
                isOpen={isSidebarOpen}
                currentView={sidebarView}
                onViewChange={(view) => {
                    setSidebarView(view);
                    if (window.innerWidth <= 900) setIsSidebarOpen(false);
                }}
                onHowItWorks={() => setIsHowItWorksOpen(true)}
            />

            {/* Content Area */}
            <div className="dashboard-main">
                {/* Dynamic Header */}
                <header className="dashboard-header">
                    <div className="dashboard-header__identity">
                        {/* Hamburger / sidebar toggle */}
                        <button
                            type="button"
                            className="icon-button dashboard-menu-button"
                            onClick={() => setIsSidebarOpen(o => !o)}
                            aria-label={isSidebarOpen ? 'Fechar menu' : 'Abrir menu'}
                            aria-expanded={isSidebarOpen}
                            aria-controls="main-navigation"
                        >
                            {isSidebarOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
                        </button>

                        {/* Logo / brand (always visible) */}
                        <div className="dashboard-title">
                            <div className="dashboard-title__mark">
                                <Briefcase size={23} aria-hidden="true" />
                            </div>
                            <div>
                                <h1>{viewMeta.title}</h1>
                                <p>{viewMeta.subtitle}</p>
                            </div>
                        </div>
                    </div>

                    <div className="dashboard-header__actions">
                        {sidebarView === 'carteira' && (
                            <>
                                <button type="button" className="toolbar-button toolbar-button--secondary" onClick={() => setIsImportModalOpen(true)}>
                                    <Upload size={18} aria-hidden="true" /> <span>Importar B3</span>
                                </button>
                                <button type="button" className="toolbar-button toolbar-button--primary" onClick={openAddModal}>
                                    <Plus size={18} aria-hidden="true" /> <span>Adicionar Ativo</span>
                                </button>
                            </>
                        )}

                        <div className="header-balance">
                            <span>
                                <BadgeDollarSign size={15} aria-hidden="true" /> Patrimônio consolidado
                            </span>
                            <strong>{(totalValue + caixaTotal).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</strong>
                        </div>
                    </div>
                </header>
                {!!portfolio.missingQuotes && <p role="status">Patrimônio parcial: há posições sem cotação. Informe o preço de referência nos detalhes do ativo.</p>}
                {notice && <div className="dashboard-notice" role="status" aria-live="polite"><CheckCircle2 size={18} aria-hidden="true" /> {notice}</div>}

                {/* Main Content Scrollable Area */}
                <main id="portfolio-content" className="dashboard-content" tabIndex={-1}>
                    {isAppLoading ? (
                        <div style={{
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'center',
                            alignItems: 'center',
                            height: '70vh',
                            gap: '2rem'
                        }}>
                            <div className="loading-bg-pulse" style={{
                                width: '120px',
                                height: '120px',
                                background: 'linear-gradient(135deg, var(--accent-primary) 0%, #3b82f6 100%)',
                                borderRadius: '32px',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                boxShadow: '0 10px 20px rgba(56, 189, 248, 0.2)'
                            }}>
                                <TrendingUp size={60} color="white" />
                            </div>
                            <div style={{ textAlign: 'center' }}>
                                <h2 className="text-gradient-premium" style={{ fontSize: '2rem', fontWeight: 950, marginBottom: '0.5rem', letterSpacing: '-1px' }}>
                                    Intelligent Portfolio
                                </h2>
                                <p style={{ color: 'var(--text-muted)', fontSize: '1rem', fontWeight: 600 }}>Sincronizando sua inteligência financeira…</p>
                                <div style={{
                                    width: '200px',
                                    height: '4px',
                                    background: 'rgba(255,255,255,0.05)',
                                    borderRadius: '10px',
                                    margin: '1.5rem auto 0',
                                    overflow: 'hidden'
                                }}>
                                    <div style={{
                                        width: '60%',
                                        height: '100%',
                                        background: 'var(--accent-primary)',
                                        borderRadius: '10px'
                                    }}></div>
                                </div>
                            </div>
                        </div>
                    ) : sidebarView === 'resultados' ? (
                        <ResultsView operations={closedOperations} loading={resultsLoading} symbols={Object.values(portfolio.ativos).flatMap(items => items.map(item => item.ticker))} />
                    ) : sidebarView === 'mercado' ? (
                        <div style={{ maxWidth: '1600px', margin: '0 auto' }}>
                            <React.Suspense fallback={<p className="import-helper">Carregando mercado…</p>}>
                                <MercadoHoje userAssets={portfolio.ativos} />
                            </React.Suspense>
                        </div>
                    ) : (
                        <div className="portfolio-workspace">
                            <nav className="analysis-nav" aria-label="Análise da carteira">
                                {([
                                    ['overview', 'Visão geral'],
                                    ['allocation', 'Alocação'],
                                    ['simulator', 'Simular aporte'],
                                    ['risks', 'Riscos'],
                                    ['assets', 'Ativos']
                                ] as const).map(([view, label]) => (
                                    <button key={view} type="button" className={analysisView === view ? 'is-active' : ''} aria-current={analysisView === view ? 'page' : undefined} onClick={() => setAnalysisView(view)}>{label}</button>
                                ))}
                            </nav>

                            {analysisView !== 'allocation' && Object.values(portfolio.ativos).every(items => !items.length) ? (
                                <EmptyPortfolio onAddAsset={openAddModal} onImport={() => setIsImportModalOpen(true)} />
                            ) : analysisView === 'assets' ? (
                                <div className="analysis-page">
                                    <div className="analysis-title-row">
                                        <div><h2>Ativos</h2><p>Posições e detalhes de cada classe.</p></div>
                                        <label className="analysis-category-select">Classe
                                            <select value={activeTab} onChange={event => setActiveTab(event.target.value)}>
                                                {TABS.map(tab => <option key={tab.id} value={tab.id}>{tab.label}</option>)}
                                            </select>
                                        </label>
                                    </div>
                                    <div className="analysis-kpis analysis-kpis--compact">
                                        <div><span>Subtotal de {TABS.find(tab => tab.id === activeTab)?.label}</span><strong>{(portfolio.totais[activeTab] || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</strong></div>
                                        <div><span>Posições</span><strong>{(portfolio.ativos[activeTab] || []).length}</strong></div>
                                    </div>
                                    {getTabData().length > 0 && <AssetAllocationChart title={['renda_fixa', 'tesouro', 'coe'].includes(activeTab) ? 'Por indexador' : 'Por ativo'} data={getTabData()} total={portfolio.totais[activeTab] || 0} showLegend={true} colors={COLORS} height="350px" innerRadius={80} outerRadius={110} />}
                                    <PortfolioTable assets={portfolio.ativos[activeTab] || []} activeTab={activeTab} onEdit={openEditModal} onDelete={handleDelete} onAddAsset={openAddModal} onCloseAsset={openCloseModal} />
                                </div>
                            ) : (
                                <PortfolioAnalytics
                                    key={selectedPortfolioId}
                                    view={analysisView}
                                    portfolio={portfolio}
                                    analysis={analysisData}
                                    onSaveSettings={saveAnalysisSettings}
                                />
                            )}
                        </div>
                    )}
                </main>
            </div >

            {/* Float Elements & Modals */}
            <button
                type="button"
                className={`ai-fab${showAIChat ? ' is-open' : ''}`}
                aria-label={showAIChat ? 'Fechar consultor IA' : 'Abrir consultor IA'}
                aria-expanded={showAIChat}
                aria-controls="ai-consultant"
                onClick={() => { if (!showAIChat) setChatOpened(true); setShowAIChat(!showAIChat); }}
            >
                {showAIChat ? <X size={24} aria-hidden="true" /> : <Sparkles size={24} aria-hidden="true" />}
            </button>

            <div id="ai-consultant" className={`ai-drawer${showAIChat ? ' is-open' : ''}`} role="dialog" aria-label="Consultor IA" aria-hidden={!showAIChat} inert={showAIChat ? undefined : true}>
                <div className="ai-drawer__header">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}><div style={{ background: 'rgba(56, 189, 248, 0.1)', padding: '0.8rem', borderRadius: '14px' }}><Sparkles size={24} color="var(--accent-blue)" /></div><div><span style={{ fontWeight: 900, fontSize: '1.2rem', display: 'block', color: 'var(--text-main)', letterSpacing: '-0.5px' }}>Consultor IA</span><span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 600 }}>Cérebro Quantitativo Ativo</span></div></div>
                    <button type="button" className="icon-button" onClick={() => setShowAIChat(false)} aria-label="Fechar consultor IA"><X size={20} aria-hidden="true" /></button>
                </div>
                <div style={{ flex: 1, overflow: 'hidden' }}>{chatOpened && <React.Suspense fallback={<p className="import-helper">Carregando consultor…</p>}><AIChat /></React.Suspense>}</div>
            </div>

            {/* Existing Modals */}
            <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title={editingAsset ? "Editar Ativo" : "Novo Ativo"}>
                <form onSubmit={handleSaveAsset}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', marginBottom: '2rem' }}>
                        {/* Categoria - Sempre visível e no topo */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                            <label style={{ color: 'var(--text-muted)', fontSize: '0.8rem', fontWeight: 600 }}>CATEGORIA</label>
                            <select
                                value={selectedCategory}
                                onChange={e => {
                                    const cat = e.target.value;
                                    setSelectedCategory(cat);
                                    setQuoteState({ status: 'idle' });
                                    // Reset placeholder fields based on category
                                    if (['cripto', 'acoes_internacionais', 'bonds', 'etfs_internacional'].includes(cat)) setNewAsset({ ...newAsset, ticker: '', precoUnitario: 0 });
                                    else if (['renda_fixa', 'tesouro', 'coe'].includes(cat)) setNewAsset({ ...newAsset, indexador: 'CDI' });
                                }}
                                style={{ background: 'var(--bg-dark)', border: '1px solid var(--glass-border)', color: 'var(--text-main)', padding: '0.8rem 1rem', borderRadius: '12px', fontSize: '1rem', outline: 'none', fontFamily: 'inherit', cursor: 'pointer' }}
                            >
                                {CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                            </select>
                        </div>

                        {/* Campos Dinâmicos conforme Categoria */}
                        <div className="asset-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.2rem' }}>
                            {/* TICKER / NOME */}
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                <label style={{ color: 'var(--text-muted)', fontSize: '0.8rem', fontWeight: 600 }}>
                                    {selectedCategory === 'cripto' ? 'MOEDA'
                                        : selectedCategory === 'imoveis' ? 'NOME DO IMÓVEL'
                                            : selectedCategory === 'fundos' ? 'NOME DO FUNDO'
                                                : ['renda_fixa', 'tesouro', 'coe'].includes(selectedCategory) ? 'NOME DO TÍTULO'
                                                    : 'TICKER'}
                                </label>

                                <input
                                    required
                                    type="text"
                                    autoComplete="off"
                                    placeholder={
                                        selectedCategory === 'acoes' ? 'Ex: ITUB4'
                                            : selectedCategory === 'acoes_internacionais' ? 'Ex: AAPL'
                                                : selectedCategory === 'etfs_internacional' ? 'Ex: VOO'
                                                    : selectedCategory === 'bonds' ? 'Ex: TLT'
                                                        : selectedCategory === 'cripto' ? 'Ex: BTC'
                                                            : selectedCategory === 'imoveis' ? 'Ex: Apartamento Centro'
                                                                : selectedCategory === 'fundos' ? 'Ex: Fundo Multimercado'
                                                                    : 'Ex: CDB Banco X'
                                    }
                                    value={newAsset.ticker}
                                    onChange={e => setNewAsset({
                                        ...newAsset,
                                        ticker: e.target.value.toUpperCase(),
                                        precoUnitario: newAsset.precoUnitario
                                    })}
                                    style={{ background: 'var(--bg-dark)', border: '1px solid var(--glass-border)', color: 'var(--text-main)', padding: '0.8rem 1rem', borderRadius: '12px', fontSize: '1rem', outline: 'none' }}
                                />
                            </div>

                            {/* INSTITUIÇÃO / EMISSOR */}
                            {['renda_fixa', 'tesouro', 'coe', 'caixa', 'acoes', 'fiis'].includes(selectedCategory) && (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                    <label style={{ color: 'var(--text-muted)', fontSize: '0.8rem', fontWeight: 600 }}>INSTITUIÇÃO</label>
                                    <select
                                        value={newAsset.Instituição}
                                        onChange={e => setNewAsset({ ...newAsset, Instituição: e.target.value })}
                                        style={{ background: 'var(--bg-dark)', border: '1px solid var(--glass-border)', color: 'var(--text-main)', padding: '0.8rem 1rem', borderRadius: '12px', fontSize: '1rem', outline: 'none' }}
                                    >
                                        <option value="">Selecione…</option>
                                        {B3_INSTITUTIONS.map(inst => <option key={inst} value={inst}>{inst}</option>)}
                                    </select>
                                </div>
                            )}

                            {/* QUANTIDADE / VALOR INVESTIDO */}
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                <label style={{ color: 'var(--text-muted)', fontSize: '0.8rem', fontWeight: 600 }}>
                                    {['renda_fixa', 'tesouro', 'coe', 'caixa', 'imoveis'].includes(selectedCategory) ? 'VALOR ATUAL' : 'QUANTIDADE'}
                                </label>
                                <input
                                    required
                                    type="number"
                                    step="any"
                                    min="0.00000001"
                                    value={newAsset.Quantidade}
                                    onChange={e => setNewAsset({ ...newAsset, Quantidade: Number(e.target.value) })}
                                    style={{ background: 'var(--bg-dark)', border: '1px solid var(--glass-border)', color: 'var(--text-main)', padding: '0.8rem 1rem', borderRadius: '12px', fontSize: '1rem', outline: 'none' }}
                                />
                            </div>

                            {/* PREÇO MÉDIO DE COMPRA */}
                            {['acoes', 'fiis', 'fundos', 'etfs', 'acoes_internacionais', 'bonds', 'etfs_internacional', 'cripto'].includes(selectedCategory) && (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                    <label style={{ color: 'var(--text-muted)', fontSize: '0.8rem', fontWeight: 600 }}>PREÇO MÉDIO DE COMPRA POR UNIDADE</label>
                                    <input
                                        type="number"
                                        step="any"
                                        min="0.00000001"
                                        value={newAsset.precoUnitario || ''}
                                        onChange={e => setNewAsset({ ...newAsset, precoUnitario: Number(e.target.value) })}
                                        style={{ background: 'var(--bg-dark)', border: '1px solid var(--glass-border)', color: 'var(--text-main)', padding: '0.8rem 1rem', borderRadius: '12px', fontSize: '1rem', outline: 'none' }}
                                    />
                                    <span
                                        aria-live={isAutomaticQuoteCategory ? 'polite' : undefined}
                                        style={{ color: quoteState.status === 'error' && isAutomaticQuoteCategory ? '#fb7185' : quoteState.status === 'success' && isAutomaticQuoteCategory ? '#34d399' : 'var(--text-muted)', fontSize: '0.75rem' }}
                                    >
                                        {isAutomaticQuoteCategory
                                            ? quoteState.message || 'Digite o ticker para pesquisar o preço em reais.'
                                            : `Valor calculado: ${(newAsset.Quantidade * (newAsset.precoUnitario || 0)).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`}
                                    </span>
                                </div>
                            )}

                            {!['renda_fixa','tesouro','coe','caixa','imoveis'].includes(selectedCategory) && <label>Cotação de referência por unidade (R$)
                                <input type="number" step="any" min="0.00000001" value={newAsset.referencePrice ?? ''} onChange={e => setNewAsset({...newAsset, referencePrice:e.target.value ? Number(e.target.value) : null})} />
                            </label>}
                            {editingAsset?.asset.source === 'b3' && !['renda_fixa', 'tesouro', 'coe', 'caixa', 'imoveis'].includes(selectedCategory) && (
                                <label style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: 10, color: 'var(--text-secondary)', fontSize: '0.88rem' }}>
                                    <input type="checkbox" checked={averagePriceConfirmed} onChange={event => setAveragePriceConfirmed(event.target.checked)} />
                                    Confirmo que este é o meu preço médio de compra. A cotação importada da B3 pode ser apenas o preço atual.
                                </label>
                            )}

                            {['renda_fixa', 'tesouro', 'coe'].includes(selectedCategory) && (
                                <>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                        <label style={{ color: 'var(--text-muted)', fontSize: '0.8rem', fontWeight: 600 }}>INDEXADOR</label>
                                        <select
                                            value={newAsset.indexador}
                                            onChange={e => setNewAsset({ ...newAsset, indexador: e.target.value })}
                                            style={{ background: 'var(--bg-dark)', border: '1px solid var(--glass-border)', color: 'var(--text-main)', padding: '0.8rem 1rem', borderRadius: '12px', fontSize: '1rem', outline: 'none' }}
                                        >
                                            <option value="CDI">CDI</option>
                                            <option value="IPCA">IPCA</option>
                                            <option value="SELIC">SELIC</option>
                                            <option value="PRE">PREFIXADO</option>
                                            <option value="OUTRO">OUTRO</option>
                                        </select>
                                    </div>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                        <label style={{ color: 'var(--text-muted)', fontSize: '0.8rem', fontWeight: 600 }}>TAXA (Ex: 110 ou 6.5)</label>
                                        <input
                                            placeholder="Ex: 110% do CDI"
                                            value={newAsset.taxa}
                                            onChange={e => setNewAsset({ ...newAsset, taxa: e.target.value })}
                                            style={{ background: 'var(--bg-dark)', border: '1px solid var(--glass-border)', color: 'var(--text-main)', padding: '0.8rem 1rem', borderRadius: '12px', fontSize: '1rem', outline: 'none' }}
                                        />
                                    </div>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                        <label style={{ color: 'var(--text-muted)', fontSize: '0.8rem', fontWeight: 600 }}>VENCIMENTO</label>
                                        <input
                                            type="date"
                                            value={newAsset.vencimento}
                                            onChange={e => setNewAsset({ ...newAsset, vencimento: e.target.value })}
                                            style={{ background: 'var(--bg-dark)', border: '1px solid var(--glass-border)', color: 'var(--text-main)', padding: '0.8rem 1rem', borderRadius: '12px', fontSize: '1rem', outline: 'none' }}
                                        />
                                    </div>
                                </>
                            )}
                        </div>
                    </div>

                    <button type="submit" disabled={isSaving} style={{ width: '100%', background: 'var(--accent-blue)', border: 'none', color: 'white', padding: '1.2rem', borderRadius: '12px', fontWeight: 800, fontSize: '1rem', cursor: isSaving ? 'not-allowed' : 'pointer', transition: 'background-color 0.2s, box-shadow 0.2s', boxShadow: '0 8px 25px rgba(56, 189, 248, 0.3)' }}>
                        {isSaving ? 'Salvando…' : editingAsset ? 'Atualizar Ativo' : 'Adicionar à Carteira'}
                    </button>
                </form>
            </Modal>

            <Modal isOpen={closingAsset !== null} onClose={() => setClosingAsset(null)} title={`Fechar operação · ${closingAsset?.ticker || ''}`}>
                {closingAsset && <form onSubmit={handleCloseOperation} style={{ display: 'grid', gap: '1rem' }}>
                    <p style={{ color: 'var(--text-muted)', margin: 0 }}>
                        A posição inteira ({closingAsset.Quantidade.toLocaleString('pt-BR')} unidades) sairá da carteira e ficará guardada em Resultados.
                    </p>
                    <p style={{ margin: 0 }}>Preço médio de compra: <strong>{(closingAsset.precoUnitario || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</strong></p>
                    <label>Preço de venda por unidade
                        <input required type="number" min="0.00000001" step="any" value={closePrice} onChange={event => setClosePrice(Number(event.target.value))}
                            style={{ display: 'block', width: '100%', marginTop: 6, padding: '0.8rem', background: 'var(--bg-dark)', color: 'var(--text-main)', border: '1px solid var(--glass-border)', borderRadius: 10 }} />
                    </label>
                    <label>Custos de venda (opcional)
                        <input type="number" min="0" step="any" value={closeFees} onChange={event => setCloseFees(Number(event.target.value))}
                            style={{ display: 'block', width: '100%', marginTop: 6, padding: '0.8rem', background: 'var(--bg-dark)', color: 'var(--text-main)', border: '1px solid var(--glass-border)', borderRadius: 10 }} />
                    </label>
                    <label>Data do fecho
                        <input required type="date" value={closeDate} onChange={event => setCloseDate(event.target.value)}
                            style={{ display: 'block', width: '100%', marginTop: 6, padding: '0.8rem', background: 'var(--bg-dark)', color: 'var(--text-main)', border: '1px solid var(--glass-border)', borderRadius: 10 }} />
                    </label>
                    <div className="glass-card" style={{ padding: '1rem', borderRadius: 10 }}>
                        Lucro estimado: <strong style={{ color: (closingAsset.Quantidade * (closePrice - (closingAsset.precoUnitario || 0)) - closeFees) >= 0 ? 'var(--accent-emerald)' : 'var(--accent-rose)' }}>
                            {(closingAsset.Quantidade * (closePrice - (closingAsset.precoUnitario || 0)) - closeFees).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                        </strong>
                    </div>
                    {closeError && <p role="alert" style={{ color: 'var(--accent-rose)', margin: 0 }}>{closeError}</p>}
                    <button type="submit" disabled={isSaving} style={{ background: 'var(--accent-emerald)', color: '#06120d', border: 0, borderRadius: 10, padding: '1rem', fontWeight: 800, cursor: 'pointer' }}>
                        {isSaving ? 'A guardar…' : 'Confirmar fecho'}
                    </button>
                </form>}
            </Modal>

            <Modal isOpen={isImportModalOpen} onClose={() => setIsImportModalOpen(false)} title="Importar Planilha B3">
                {isImportModalOpen && <React.Suspense fallback={<p className="import-helper">Preparando leitura da planilha…</p>}>
                    <B3Importer onImport={handleBatchImport} onClose={() => setIsImportModalOpen(false)} />
                </React.Suspense>}
            </Modal>

            <Modal isOpen={isCreatingPortfolio} onClose={() => setIsCreatingPortfolio(false)} title="Nova Carteira">
                <form onSubmit={handleCreatePortfolio}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '2rem' }}>
                        <label style={{ color: 'var(--text-muted)', fontSize: '0.9rem', fontWeight: 600 }}>NOME DA CARTEIRA</label>
                        <input
                            required
                            autoFocus
                            placeholder="Ex: Aposentadoria, Dividendos…"
                            value={newPortfolioName}
                            onChange={e => setNewPortfolioName(e.target.value)}
                            style={{ background: 'var(--bg-dark)', border: '1px solid var(--glass-border)', color: 'var(--text-main)', padding: '1rem', borderRadius: '12px', fontSize: '1.1rem', outline: 'none' }}
                        />
                    </div>
                    <button type="submit" style={{ width: '100%', background: 'var(--accent-blue)', border: 'none', color: 'white', padding: '1.2rem', borderRadius: '12px', fontWeight: 800, fontSize: '1rem', cursor: 'pointer' }}>
                        Criar Carteira
                    </button>
                </form>
            </Modal>

            <HowItWorksModal
                isOpen={isHowItWorksOpen}
                onClose={() => setIsHowItWorksOpen(false)}
            />
        </div >
    );
};

export default Dashboard;
