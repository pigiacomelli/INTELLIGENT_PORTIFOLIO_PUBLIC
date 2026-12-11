import { CircleDollarSign, HardDrive, LineChart, Rocket, Wallet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

interface SidebarProps {
    currentView: string;
    onViewChange: (view: string) => void;
    onHowItWorks: () => void;
    isOpen: boolean;
}

type MenuItem = {
    id: string;
    label: string;
    icon: LucideIcon;
};

const menuItems: MenuItem[] = [
    { id: 'carteira', label: 'Minha Carteira', icon: Wallet },
    { id: 'resultados', label: 'Resultados', icon: CircleDollarSign },
    { id: 'mercado', label: 'Mercado', icon: LineChart },
];

export function Sidebar({ currentView, onViewChange, onHowItWorks, isOpen }: SidebarProps) {
    return (
        <aside
            id="main-navigation"
            className={`sidebar-collapsible${isOpen ? '' : ' closed'}`}
            aria-hidden={!isOpen}
            inert={isOpen ? undefined : true}
        >
            <div className="sidebar-brand">
                <div className="sidebar-brand__mark" aria-hidden="true">
                    <img src="/logo_icon.png" alt="" width="32" height="32" />
                </div>
                <div className="sidebar-brand__copy">
                    <strong>Intelligent Portfolio</strong>
                    <span>Painel pessoal</span>
                </div>
            </div>

            <nav className="sidebar-nav" aria-label="Navegação principal">
                {menuItems.map(({ id, label, icon: Icon }) => (
                    <button
                        key={id}
                        type="button"
                        className={`sidebar-nav__item${currentView === id ? ' is-active' : ''}`}
                        onClick={() => onViewChange(id)}
                        aria-current={currentView === id ? 'page' : undefined}
                        aria-label={isOpen ? undefined : label}
                    >
                        <Icon size={20} aria-hidden="true" />
                        <span>{label}</span>
                    </button>
                ))}
            </nav>

            <div className="sidebar-footer">
                <button type="button" className="sidebar-help" onClick={onHowItWorks}>
                    <Rocket size={18} aria-hidden="true" />
                    <span>Como funciona</span>
                </button>
                <div className="sidebar-storage" role="status">
                    <HardDrive size={18} aria-hidden="true" />
                    <div>
                        <strong>Dados locais</strong>
                        <span>Neste computador</span>
                    </div>
                </div>
            </div>
        </aside>
    );
}
