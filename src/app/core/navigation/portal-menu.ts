/** Sidebar menu of the portal; the dashboard shortcuts use the same entries. */
export type NavItem = { path: string; icon: string; label: string };

export const NAV_SECTIONS: { title: string; items: NavItem[] }[] = [
  {
    title: 'nav.section.overview',
    items: [
      { path: '/dashboard', icon: 'space_dashboard', label: 'nav.dashboard' },
      { path: '/contracts', icon: 'history_edu', label: 'nav.contracts' },
      { path: '/financial', icon: 'receipt_long', label: 'nav.financial' },
      { path: '/ged', icon: 'folder_copy', label: 'nav.ged' },
      { path: '/conversations', icon: 'forum', label: 'nav.conversations' },
      { path: '/crm', icon: 'workspaces', label: 'nav.crm' },
      { path: '/dns', icon: 'shield', label: 'nav.dns' },
      { path: '/logs', icon: 'receipt_long', label: 'nav.logs' },
      { path: '/hr', icon: 'badge', label: 'nav.hr' },
      { path: '/pos', icon: 'point_of_sale', label: 'nav.pos' },
      { path: '/infragis', icon: 'map', label: 'nav.infragis' },
      { path: '/authentication', icon: 'router', label: 'nav.authentication' },
      { path: '/vps', icon: 'dns', label: 'nav.vps' },
      { path: '/storage', icon: 'cloud', label: 'nav.storage' },
      { path: '/smtp', icon: 'mail', label: 'nav.smtp' },
      { path: '/webhost', icon: 'language', label: 'nav.webhost' },
      { path: '/website', icon: 'web', label: 'nav.website' },
      { path: '/voip', icon: 'phone_in_talk', label: 'nav.voip' },
      { path: '/security', icon: 'security', label: 'nav.security' },
      { path: '/isp-provider', icon: 'business', label: 'nav.ispProvider' },
      { path: '/internet', icon: 'router', label: 'nav.internet' },
      { path: '/services', icon: 'dns', label: 'nav.services' },
      { path: '/support', icon: 'support_agent', label: 'nav.support' },
      { path: '/assistant', icon: 'smart_toy', label: 'nav.assistant' },
      { path: '/managed-support', icon: 'router', label: 'nav.managedSupport' },
    ],
  },
  {
    title: 'nav.section.account',
    items: [
      { path: '/users', icon: 'group', label: 'nav.users' },
      { path: '/connected-apps', icon: 'apps', label: 'nav.connectedApps' },
      { path: '/profile', icon: 'person', label: 'nav.profile' },
    ],
  },
];
