import { useCallback, useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import StaffProfileModal from "./StaffProfileModal";
import BranchSelectorPanel, { BranchSelectorButton } from "./BranchSelectorMenu";
import Logo from "../../RCLPG_Logo.jpg";
import { DesktopSalesLogNavDropdown, MobileSalesLogNavDropdown } from "./SalesLogNavDropdown";
import { DesktopInventoryNavDropdown, MobileInventoryNavDropdown } from "./InventoryNavDropdown";
import { getManilaYear } from "../utils/dates";

const navClass = ({ isActive }) =>
  `px-3 py-2.5 text-sm font-semibold rounded-xl whitespace-nowrap transition ${
    isActive
      ? "text-red-600 bg-red-50"
      : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
  }`;

// Mobile menu items share the active red style used by the mobile dropdowns.
const mobileNavClass = ({ isActive }) =>
  `flex min-h-[40px] items-center rounded-xl px-3 py-3 text-sm transition ${
    isActive
      ? "bg-red-50 font-bold text-red-600"
      : "font-semibold text-slate-600 hover:bg-slate-100"
  }`;

function ProfileIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5 shrink-0" aria-hidden="true">
      <path d="M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm0 2c-4.42 0-8 2.24-8 5v1a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-1c0-2.76-3.58-5-8-5Z" />
    </svg>
  );
}

export default function Layout({ children }) {
  const { logout, admin, isAdministrator, canSwitchBranch, branches, selectedBranchId, switchBranch } = useAuth();
  const activeBranchId = canSwitchBranch
    ? (selectedBranchId && selectedBranchId !== "all" ? selectedBranchId : admin?.branchId)
    : admin?.branchId;
  const currentBranch = branches.find((branch) => branch.branch_id === activeBranchId);
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [branchMenuOpen, setBranchMenuOpen] = useState(false);
  const closeBranchMenu = useCallback(() => setBranchMenuOpen(false), []);
  const currentBranchLabel = currentBranch?.name || (admin?.branchId ? "Assigned Branch" : "All Branches");

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  return (
    <div className="min-h-full flex flex-col">
      <header className="sticky top-0 z-40 w-full bg-white border-b border-slate-200 shadow-sm">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
          <div className="grid h-24 grid-cols-[auto_1fr_auto] items-center gap-4">
            <div className="flex items-center space-x-4">
              <img
                src={Logo}
                alt="RCLPG Logo"
                onError={(e) => {
                  e.currentTarget.src = "https://placehold.co/80x80?text=RCLPG";
                }}
                className="h-16 w-16 shrink-0 object-contain rounded-xl shadow-sm border border-slate-100"
              />
              <div className="flex flex-col">
                <span className="text-lg font-black text-slate-900 tracking-tight leading-none">
                  RCLPG Portal
                </span>
                <span className="text-[11px] text-red-600 font-bold tracking-wider uppercase mt-1">
                  {currentBranchLabel}
                </span>
              </div>
            </div>

            <nav className="hidden xl:inline-flex items-center justify-center gap-0.5 justify-self-center" aria-label="Main Navigation">
              <NavLink to="/dashboard" className={navClass} end>
                Dashboard &amp; Sales
              </NavLink>
              <DesktopInventoryNavDropdown navClass={navClass} />
              <DesktopSalesLogNavDropdown navClass={navClass} />
              <NavLink to="/credit-logs" className={navClass}>
                Credit Logs
              </NavLink>
            </nav>

            <div className="hidden xl:flex items-center justify-end gap-2 justify-self-end">
              {canSwitchBranch && (
                <BranchSelectorButton
                  open={branchMenuOpen}
                  onClick={() => setBranchMenuOpen((current) => !current)}
                />
              )}
              {isAdministrator ? (
                <NavLink
                  to="/admin/profile"
                  className={(state) => `${navClass(state)} inline-flex items-center gap-2`}
                >
                  <ProfileIcon />
                  Admin Profile
                </NavLink>
              ) : (
                <button
                  type="button"
                  onClick={() => setProfileOpen(true)}
                  className={`${navClass({ isActive: profileOpen })} inline-flex items-center gap-2`}
                  aria-label="Open profile"
                >
                  <ProfileIcon />
                  Profile
                </button>
              )}
            </div>

            <button
              type="button"
              className="xl:hidden col-start-3 justify-self-end text-slate-600 min-h-[40px] min-w-[40px] flex items-center justify-center p-2 rounded-xl"
              aria-label="Toggle menu"
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen((v) => !v)}
            >
              <svg
                className="h-6 w-6"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M4 6h16M4 12h16M4 18h16"
                />
              </svg>
            </button>
          </div>
        </div>

        <div className="xl:hidden">
          {mobileOpen && (
            <button
              type="button"
              className="fixed inset-0 z-40 bg-slate-950/50"
              aria-label="Close navigation menu"
              onClick={() => setMobileOpen(false)}
            />
          )}
          <div
            className={`fixed top-0 right-0 z-50 flex h-full w-full flex-col border-l border-slate-200 bg-white shadow-2xl transition-transform duration-300 ${mobileOpen ? "translate-x-0" : "translate-x-full"}`}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-4">
              <div>
                <p className="text-sm font-black text-slate-900">Menu</p>
                <p className="text-xs text-slate-500">Navigate the portal</p>
              </div>
              <button
                type="button"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                aria-label="Close menu"
                onClick={() => setMobileOpen(false)}
              >
                <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <nav className="flex-1 space-y-2 overflow-y-auto px-4 py-4" aria-label="Mobile Navigation">
              {canSwitchBranch && (
                <div className="pb-2">
                  <BranchSelectorButton
                    fullWidth
                    open={branchMenuOpen}
                    currentName={currentBranchLabel}
                    onClick={() => {
                      setMobileOpen(false);
                      setBranchMenuOpen(true);
                    }}
                  />
                </div>
              )}
              <NavLink
                to="/dashboard"
                end
                className={mobileNavClass}
                onClick={() => setMobileOpen(false)}
              >
                Dashboard & Sales
              </NavLink>
              <MobileInventoryNavDropdown onNavigate={() => setMobileOpen(false)} />
              <MobileSalesLogNavDropdown onNavigate={() => setMobileOpen(false)} />
              <NavLink
                to="/credit-logs"
                className={mobileNavClass}
                onClick={() => setMobileOpen(false)}
              >
                Credit Logs
              </NavLink>
              {isAdministrator && (
                <NavLink
                  to="/admin/profile"
                  className={mobileNavClass}
                  onClick={() => setMobileOpen(false)}
                >
                  Admin Profile
                </NavLink>
              )}
              {!isAdministrator && (
                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen(true);
                    setMobileOpen(false);
                  }}
                  className={`${mobileNavClass({ isActive: profileOpen })} w-full text-left`}
                >
                  Profile
                </button>
              )}
            </nav>
            <div className="border-t border-slate-200 p-4">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full min-h-[40px] rounded-lg bg-slate-800 px-3 py-3 text-xs font-bold text-white"
              >
                Logout
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Remount the routed page on branch switch so every view refetches with the new X-Branch-Id. */}
      <main
        key={selectedBranchId || "all"}
        className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-6"
      >
        {children}
      </main>

      <footer className="bg-white border-t border-slate-200 py-4 mt-auto text-center text-xs text-slate-400 font-medium">
        <p>
          &copy; {getManilaYear()} RCLPG Portal. All rights reserved.
        </p>
      </footer>

      <BranchSelectorPanel open={branchMenuOpen} onClose={closeBranchMenu} />

      {profileOpen && !isAdministrator && (
        <StaffProfileModal onClose={() => setProfileOpen(false)} onLogout={handleLogout} />
      )}
    </div>
  );
}
