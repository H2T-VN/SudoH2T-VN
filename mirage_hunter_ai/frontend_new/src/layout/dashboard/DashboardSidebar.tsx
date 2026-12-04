import { Link, NavLink, useLocation } from "react-router-dom";
import { IoChevronBack, IoChevronForward, IoClose } from "react-icons/io5";

import { getDashboardPath, dashboardMenuGroups } from "./dashboardNavigation";
import type { BackendHealth } from "./useBackendHealth";
import styles from "./dashboardLayout.module.css";

const healthLabels: Record<BackendHealth, string> = {
  connecting: "Connecting backend...",
  online: "Backend is running.",
  offline: "Backend not responding",
};

interface DashboardSidebarProps {
  collapsed: boolean;
  mobileOpen: boolean;
  health: BackendHealth;
  onCloseMobile: () => void;
  onToggleCollapsed: () => void;
}

export function DashboardSidebar({ collapsed, mobileOpen, health, onCloseMobile, onToggleCollapsed }: DashboardSidebarProps) {
  const location = useLocation();

  return (
    <>
      <aside className={`${styles.sidebar} ${mobileOpen ? styles.sidebarOpen : ""}`} aria-label="Navigate the Dashboard">
        <div className={styles.sidebarTop}>
          <Link className={styles.logo} to="/mainLayout" onClick={onCloseMobile} aria-label="Back to the MirageHunter AI home page">
            <span className={styles.logoMark}>MH</span>
            <span className={styles.logoText}>Mirage Hunter AI</span>
          </Link>
          <button className={styles.mobileClose} type="button" onClick={onCloseMobile} aria-label="Close the Dashboard menu">
            <IoClose size={20} aria-hidden="true" />
          </button>
        </div>

        <nav className={styles.navigation} aria-label="Dashboard items">
          {dashboardMenuGroups.map((group) => (
            <div className={styles.menuGroup} key={group.label ?? "overview"}>
              {group.label ? <p className={styles.groupLabel}>{group.label}</p> : null}
              <div className={styles.menuItems}>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const itemPath = getDashboardPath(item.id);
                  const isCurrent = location.pathname === itemPath;

                  return (
                    <NavLink
                      aria-current={isCurrent ? "page" : undefined}
                      className={({ isActive }) => `${styles.menuItem} ${isActive ? styles.menuItemActive : ""}`.trim()}
                      end
                      key={item.id}
                      onClick={onCloseMobile}
                      title={collapsed ? item.label : undefined}
                      to={getDashboardPath(item.id)}
                    >
                      <Icon className={styles.menuIcon} size={19} aria-hidden="true" />
                      <span className={styles.menuLabel}>{item.label}</span>
                      {item.live ? <span className={styles.liveDot} aria-label="Live" /> : null}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className={styles.sidebarBottom}>
          <div className={`${styles.healthStatus} ${styles[`health-${health}`]}`} title={collapsed ? healthLabels[health] : undefined}>
            <span className={styles.healthDot} aria-hidden="true" />
            <span className={styles.healthCopy}>{healthLabels[health]}</span>
          </div>
          <button
            className={styles.collapseButton}
            type="button"
            onClick={onToggleCollapsed}
            aria-label={collapsed ? "Expand the sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand the sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <IoChevronForward size={18} aria-hidden="true" /> : <IoChevronBack size={18} aria-hidden="true" />}
            <span className={styles.toggleText}>{collapsed ? "Expand the sidebar" : "Collapse sidebar"}</span>
          </button>
        </div>
      </aside>
      <button className={`${styles.overlay} ${mobileOpen ? styles.overlayVisible : ""}`} type="button" onClick={onCloseMobile} aria-label="Close the Dashboard menu" />
    </>
  );
}
