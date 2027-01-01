import { Routes } from '@angular/router';
import { authGuard } from './core/auth/auth.guard';
import { GuestLayoutComponent } from './layout/guest-layout.component';
import { PortalLayoutComponent } from './layout/portal-layout.component';
import { LoginPageComponent } from './pages/login-page.component';
import { ConnectionTestPageComponent } from './pages/connection-test/connection-test-page.component';
import { DashboardPageComponent } from './pages/dashboard/dashboard-page.component';
import { FinancialPageComponent } from './pages/financial/financial-page.component';
import { ServicesPageComponent } from './pages/services/services-page.component';
import { SupportPageComponent } from './pages/support/support-page.component';
import { ProfilePageComponent } from './pages/profile/profile-page.component';
import { UsersPageComponent } from './pages/users/users-page.component';

export const routes: Routes = [
  {
    path: 'auth',
    component: GuestLayoutComponent,
    children: [{ path: 'login', component: LoginPageComponent }],
  },
  {
    // Public: the subscriber opens it without signing in when the connection fails.
    path: 'teste',
    component: GuestLayoutComponent,
    children: [{ path: '', component: ConnectionTestPageComponent }],
  },
  {
    // Public: new visitors can subscribe to an ISP plan without signing in.
    path: 'assinar',
    component: GuestLayoutComponent,
    children: [
      {
        path: '',
        loadComponent: () =>
          import('./pages/internet/public-signup-page.component').then(
            (m) => m.PublicSignupPageComponent,
          ),
      },
    ],
  },
  {
    // Public: mailbox password links are one-time links and must not require a portal session.
    path: 'webhost/definir-senha',
    component: GuestLayoutComponent,
    children: [
      {
        path: '',
        loadComponent: () =>
          import('./pages/webhost/set-password-page.component').then(
            (m) => m.SetPasswordPageComponent,
          ),
      },
    ],
  },
  {
    path: '',
    component: PortalLayoutComponent,
    canActivate: [authGuard],
    canActivateChild: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: 'dashboard', component: DashboardPageComponent },
      {
        path: 'contracts',
        loadComponent: () =>
          import('./pages/contracts/contracts-page.component').then(
            (m) => m.ContractsPageComponent,
          ),
      },
      {
        path: 'ged',
        loadComponent: () =>
          import('./pages/ged/ged-page.component').then((m) => m.GedPageComponent),
      },
      {
        path: 'conversations',
        loadComponent: () =>
          import('./pages/conversations/conversations-page.component').then(
            (m) => m.ConversationsPageComponent,
          ),
      },
      {
        path: 'crm',
        loadComponent: () =>
          import('./pages/crm/crm-page.component').then((m) => m.CrmPageComponent),
      },
      {
        path: 'authentication',
        loadComponent: () =>
          import('./pages/authentication/authentication-page.component').then(
            (m) => m.AuthenticationPageComponent,
          ),
      },
      {
        path: 'dns',
        loadComponent: () =>
          import('./pages/dns/dns-page.component').then((m) => m.DnsPageComponent),
      },
      {
        path: 'hr',
        loadComponent: () => import('./pages/hr/hr-page.component').then((m) => m.HrPageComponent),
      },
      {
        path: 'pos',
        loadComponent: () => import('./pages/pos/pos-page.component').then((m) => m.PosPageComponent),
      },
      {
        path: 'infragis',
        loadComponent: () =>
          import('./pages/infragis/infragis-page.component').then((m) => m.InfraGisPageComponent),
      },
      {
        path: 'security',
        loadComponent: () =>
          import('./pages/security/security-page.component').then((m) => m.SecurityPageComponent),
      },
      {
        path: 'logs',
        loadComponent: () =>
          import('./pages/logs/logs-page.component').then((m) => m.LogsPageComponent),
      },
      {
        path: 'vps',
        loadComponent: () =>
          import('./pages/vps/vps-page.component').then((m) => m.VpsPageComponent),
      },
      {
        path: 'isp-provider',
        loadComponent: () =>
          import('./pages/isp-provider/isp-provider-page.component').then(
            (m) => m.IspProviderPageComponent,
          ),
      },
      {
        path: 'internet',
        loadComponent: () =>
          import('./pages/internet/internet-page.component').then(
            (m) => m.InternetPageComponent,
          ),
      },
      {
        path: 'help/:slug',
        loadComponent: () =>
          import('./pages/help/help-page.component').then((m) => m.HelpPageComponent),
      },
      {
        path: 'storage',
        loadComponent: () =>
          import('./pages/storage/storage-page.component').then((m) => m.StoragePageComponent),
      },
      {
        path: 'managed-support',
        loadComponent: () =>
          import('./pages/managed-support/managed-support-page.component').then(
            (m) => m.ManagedSupportPageComponent,
          ),
      },
      {
        path: 'smtp',
        loadComponent: () =>
          import('./pages/smtp/smtp-page.component').then((m) => m.SmtpPageComponent),
      },
      {
        path: 'webhost',
        loadComponent: () =>
          import('./pages/webhost/webhost-page.component').then((m) => m.WebhostPageComponent),
      },
      {
        path: 'website',
        loadComponent: () =>
          import('./pages/website/website-page.component').then((m) => m.WebsitePageComponent),
      },
      {
        path: 'website/:uuid/edit',
        loadComponent: () =>
          import('./pages/website/website-editor-page.component').then((m) => m.WebsiteEditorPageComponent),
        canDeactivate: [
          (component: import('./pages/website/website-editor-page.component').WebsiteEditorPageComponent) =>
            component.canDeactivate(),
        ],
      },
      {
        path: 'voip',
        loadComponent: () =>
          import('./pages/voip/voip-page.component').then((m) => m.VoipPageComponent),
      },
      { path: 'financial', component: FinancialPageComponent },
      { path: 'services', component: ServicesPageComponent },
      { path: 'support', component: SupportPageComponent },
      {
        path: 'support/tickets/:uuid',
        loadComponent: () =>
          import('./pages/support/support-ticket-detail.component').then(
            (m) => m.SupportTicketDetailComponent,
          ),
      },
      {
        path: 'assistant',
        loadComponent: () =>
          import('./pages/assistant/assistant-page.component').then(
            (m) => m.AssistantPageComponent,
          ),
      },
      {
        path: 'oauth/consent',
        loadComponent: () =>
          import('./pages/oauth/consent-page.component').then((m) => m.ConsentPageComponent),
      },
      {
        path: 'mcp/proposals/:uuid',
        loadComponent: () =>
          import('./pages/mcp-proposals/mcp-proposal-page.component').then(
            (m) => m.McpProposalPageComponent,
          ),
      },
      {
        path: 'connected-apps',
        loadComponent: () =>
          import('./pages/connected-apps/connected-apps-page.component').then(
            (m) => m.ConnectedAppsPageComponent,
          ),
      },
      { path: 'profile', component: ProfilePageComponent },
      { path: 'users', component: UsersPageComponent },
    ],
  },
  { path: '**', redirectTo: 'dashboard' },
];
