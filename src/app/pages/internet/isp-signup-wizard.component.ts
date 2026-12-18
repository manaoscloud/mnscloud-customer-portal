import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  formatZipMask,
  isValidEmail,
  isValidStateCode,
  isValidZip,
  normalizeZipDigits,
  speedLabel,
} from './internet.model';
import {
  type IspSignupAddress,
  type IspSignupContract,
  type IspSignupCoverageResult,
  type IspSignupMode,
  type IspSignupPlan,
  type IspSignupResult,
  formatSignupPrice,
  generateIdempotencyKey,
  isValidCpfOrCnpj,
  isValidPhone,
  mapIspSignupErrorKey,
  normalizeDocumentDigits,
  normalizePhoneDigits,
} from './isp-signup.model';
import { IspSignupService } from './isp-signup.service';

export type IspSignupStep = 'plan' | 'address' | 'contract' | 'done';

@Component({
  selector: 'mcp-isp-signup-wizard',
  imports: [
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    TranslocoPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="signup-wizard" [attr.data-mode]="mode()">
      <header class="wizard-header">
        <div>
          <h2>{{ 'internet.signup.title' | transloco }}</h2>
          <p>{{ 'internet.signup.subtitle' | transloco }}</p>
        </div>
        @if (mode() === 'portal' && step() !== 'done') {
          <button matButton="outlined" type="button" (click)="cancelled.emit()">
            <mat-icon>close</mat-icon>
            {{ 'internet.signup.cancel' | transloco }}
          </button>
        }
      </header>

      <ol class="wizard-steps" aria-label="Signup steps">
        <li [class.active]="step() === 'plan'" [class.done]="stepIndex() > 0">
          <span class="step-num">1</span>
          <span>{{ 'internet.signup.stepPlan' | transloco }}</span>
        </li>
        <li [class.active]="step() === 'address'" [class.done]="stepIndex() > 1">
          <span class="step-num">2</span>
          <span>{{ 'internet.signup.stepAddress' | transloco }}</span>
        </li>
        <li [class.active]="step() === 'contract'" [class.done]="stepIndex() > 2">
          <span class="step-num">3</span>
          <span>{{ 'internet.signup.stepContract' | transloco }}</span>
        </li>
        <li [class.active]="step() === 'done'">
          <span class="step-num">4</span>
          <span>{{ 'internet.signup.stepDone' | transloco }}</span>
        </li>
      </ol>

      @if (step() === 'plan') {
        <div class="wizard-panel" data-testid="signup-step-plan">
          @if (loadingPlans()) {
            <p role="status">{{ 'internet.signup.loadingPlans' | transloco }}</p>
          } @else if (plansErrorKey()) {
            <div class="notice" role="alert">
              <p>{{ plansErrorKey()! | transloco }}</p>
              <button matButton="outlined" type="button" (click)="loadPlans()">
                {{ 'internet.signup.retry' | transloco }}
              </button>
            </div>
          } @else if (plans().length === 0) {
            <p class="empty-plans">{{ 'internet.signup.noPlans' | transloco }}</p>
          } @else {
            <div class="plans-grid">
              @for (plan of plans(); track plan.planUUID) {
                <article
                  class="plan-card"
                  [class.selected]="selectedPlan()?.planUUID === plan.planUUID"
                  data-testid="signup-plan-card"
                >
                  <div class="plan-head">
                    <h3>{{ plan.name }}</h3>
                    @if (plan.technology) {
                      <span class="tech-badge">{{ plan.technology }}</span>
                    }
                  </div>

                  <div class="plan-speed">
                    <mat-icon>speed</mat-icon>
                    <span>
                      {{ speed(plan.downloadKbps) }} / {{ speed(plan.uploadKbps) }}
                    </span>
                  </div>

                  <div class="plan-price">
                    <strong>{{ formatPrice(plan.monthlyPrice, plan.currency) }}</strong>
                    <span>/{{ 'internet.signup.perMonth' | transloco }}</span>
                  </div>

                  <ul class="plan-meta">
                    <li>
                      {{ 'internet.signup.installationFee' | transloco }}:
                      <strong>
                        {{
                          plan.installationFee > 0
                            ? formatPrice(plan.installationFee, plan.currency)
                            : ('internet.signup.freeInstallation' | transloco)
                        }}
                      </strong>
                    </li>
                    <li>
                      {{ 'internet.signup.fidelity' | transloco }}:
                      <strong>
                        {{
                          plan.fidelityMonths > 0
                            ? ('internet.signup.fidelityMonths'
                              | transloco: { months: plan.fidelityMonths })
                            : ('internet.signup.noFidelity' | transloco)
                        }}
                      </strong>
                    </li>
                  </ul>

                  <button
                    matButton="filled"
                    type="button"
                    data-testid="select-plan-btn"
                    (click)="selectPlan(plan)"
                  >
                    {{ 'internet.signup.selectPlan' | transloco }}
                  </button>
                </article>
              }
            </div>
          }
        </div>
      }

      @if (step() === 'address') {
        <div class="wizard-panel" data-testid="signup-step-address">
          @if (selectedPlan(); as plan) {
            <div class="selected-plan-summary">
              <span>{{ 'internet.signup.selectedPlan' | transloco }}:</span>
              <strong>{{ plan.name }}</strong>
              <span>· {{ formatPrice(plan.monthlyPrice, plan.currency) }}</span>
            </div>
          }

          @if (mode() === 'public') {
            <fieldset class="form-section">
              <legend>{{ 'internet.signup.customerSection' | transloco }}</legend>
              <div class="form-grid">
                <mat-form-field appearance="outline" class="full-span">
                  <mat-label>{{ 'internet.signup.customerName' | transloco }}</mat-label>
                  <input
                    matInput
                    [ngModel]="customerName()"
                    (ngModelChange)="customerName.set($event)"
                    name="customerName"
                    maxlength="150"
                    required
                  />
                </mat-form-field>

                <mat-form-field appearance="outline">
                  <mat-label>{{ 'internet.signup.customerDocument' | transloco }}</mat-label>
                  <input
                    matInput
                    [ngModel]="customerDocument()"
                    (ngModelChange)="customerDocument.set($event)"
                    name="customerDocument"
                    maxlength="20"
                    required
                  />
                </mat-form-field>

                <mat-form-field appearance="outline">
                  <mat-label>{{ 'internet.signup.customerPhone' | transloco }}</mat-label>
                  <input
                    matInput
                    [ngModel]="customerPhone()"
                    (ngModelChange)="customerPhone.set($event)"
                    name="customerPhone"
                    maxlength="20"
                    required
                  />
                </mat-form-field>

                <mat-form-field appearance="outline" class="full-span">
                  <mat-label>{{ 'internet.signup.customerEmail' | transloco }}</mat-label>
                  <input
                    matInput
                    type="email"
                    [ngModel]="customerEmail()"
                    (ngModelChange)="customerEmail.set($event)"
                    name="customerEmail"
                    maxlength="320"
                    required
                  />
                </mat-form-field>

                <div class="hp-field" aria-hidden="true">
                  <label for="isp-signup-website">Website</label>
                  <input
                    id="isp-signup-website"
                    type="text"
                    tabindex="-1"
                    autocomplete="off"
                    [ngModel]="honeypot()"
                    (ngModelChange)="honeypot.set($event)"
                    name="website"
                  />
                </div>
              </div>
            </fieldset>
          }

          <fieldset class="form-section">
            <legend>{{ 'internet.signup.addressSection' | transloco }}</legend>
            <div class="form-grid">
              <mat-form-field appearance="outline">
                <mat-label>{{ 'internet.requests.zipLabel' | transloco }}</mat-label>
                <input
                  matInput
                  [ngModel]="zip()"
                  (ngModelChange)="onZipChange($event)"
                  name="zip"
                  maxlength="9"
                  required
                />
              </mat-form-field>

              <mat-form-field appearance="outline">
                <mat-label>{{ 'internet.requests.districtLabel' | transloco }}</mat-label>
                <input
                  matInput
                  [ngModel]="district()"
                  (ngModelChange)="district.set($event)"
                  name="district"
                  maxlength="100"
                  required
                />
              </mat-form-field>

              <mat-form-field appearance="outline" class="full-span">
                <mat-label>{{ 'internet.requests.streetLabel' | transloco }}</mat-label>
                <input
                  matInput
                  [ngModel]="street()"
                  (ngModelChange)="street.set($event)"
                  name="street"
                  maxlength="200"
                  required
                />
              </mat-form-field>

              <mat-form-field appearance="outline">
                <mat-label>{{ 'internet.requests.numberLabel' | transloco }}</mat-label>
                <input
                  matInput
                  [ngModel]="number()"
                  (ngModelChange)="number.set($event)"
                  name="number"
                  maxlength="30"
                  required
                />
              </mat-form-field>

              <mat-form-field appearance="outline">
                <mat-label>{{ 'internet.requests.complementLabel' | transloco }}</mat-label>
                <input
                  matInput
                  [ngModel]="complement()"
                  (ngModelChange)="complement.set($event)"
                  name="complement"
                  maxlength="100"
                />
              </mat-form-field>

              <mat-form-field appearance="outline">
                <mat-label>{{ 'internet.requests.cityLabel' | transloco }}</mat-label>
                <input
                  matInput
                  [ngModel]="city()"
                  (ngModelChange)="onLocalityChange('city', $event)"
                  name="city"
                  maxlength="100"
                  required
                />
              </mat-form-field>

              <mat-form-field appearance="outline">
                <mat-label>{{ 'internet.requests.stateLabel' | transloco }}</mat-label>
                <input
                  matInput
                  [ngModel]="state()"
                  (ngModelChange)="onLocalityChange('state', $event)"
                  name="state"
                  maxlength="2"
                  required
                />
              </mat-form-field>
            </div>
          </fieldset>

          @if (coverageResult(); as cov) {
            <div
              class="coverage-banner"
              [class.covered]="cov.coverage === 'covered'"
              [class.manual]="cov.coverage === 'manual'"
              role="status"
              data-testid="coverage-banner"
            >
              <mat-icon>{{ cov.coverage === 'covered' ? 'check_circle' : 'schedule' }}</mat-icon>
              <span>
                {{
                  (cov.coverage === 'covered'
                    ? 'internet.signup.coverageCovered'
                    : 'internet.signup.coverageManual') | transloco
                }}
              </span>
            </div>
          }

          @if (addressErrorKey()) {
            <p class="form-error" role="alert">{{ addressErrorKey()! | transloco }}</p>
          }

          <div class="wizard-actions">
            <button matButton="outlined" type="button" (click)="step.set('plan')">
              {{ 'internet.signup.back' | transloco }}
            </button>
            <button
              matButton="outlined"
              type="button"
              data-testid="check-coverage-btn"
              [disabled]="checkingCoverage()"
              (click)="checkCoverage()"
            >
              <mat-icon>location_searching</mat-icon>
              {{
                (checkingCoverage()
                  ? 'internet.signup.checkingCoverage'
                  : 'internet.signup.checkCoverage') | transloco
              }}
            </button>
            <button
              matButton="filled"
              type="button"
              data-testid="continue-to-contract-btn"
              [disabled]="checkingCoverage() || loadingContract()"
              (click)="proceedToContract()"
            >
              {{ 'internet.signup.continue' | transloco }}
            </button>
          </div>
        </div>
      }

      @if (step() === 'contract') {
        <div class="wizard-panel" data-testid="signup-step-contract">
          @if (loadingContract()) {
            <p role="status">{{ 'internet.signup.loadingContract' | transloco }}</p>
          } @else if (contractErrorKey()) {
            <div class="notice" role="alert" data-testid="contract-error">
              <p>{{ contractErrorKey()! | transloco }}</p>
            </div>
          } @else if (contract(); as doc) {
            <div class="contract-box">
              <div class="contract-meta">
                <strong>{{ doc.title || ('internet.signup.contractTitle' | transloco) }}</strong>
                <small>{{ 'internet.signup.contractRevision' | transloco: { rev: doc.revision } }}</small>
              </div>
              <pre class="contract-body" data-testid="contract-body">{{ doc.body }}</pre>
            </div>

            <mat-checkbox
              [ngModel]="accepted()"
              (ngModelChange)="accepted.set($event)"
              data-testid="accept-contract-checkbox"
            >
              {{ 'internet.signup.acceptTerms' | transloco }}
            </mat-checkbox>
          }

          @if (submitErrorKey()) {
            <p class="form-error" role="alert" data-testid="submit-error">
              {{ submitErrorKey()! | transloco }}
            </p>
          }

          <div class="wizard-actions">
            <button
              matButton="outlined"
              type="button"
              [disabled]="submitting()"
              (click)="step.set('address')"
            >
              {{ 'internet.signup.back' | transloco }}
            </button>
            <button
              matButton="filled"
              type="button"
              data-testid="submit-signup-btn"
              [disabled]="!accepted() || !contract() || !!contractErrorKey() || submitting()"
              (click)="submit()"
            >
              <mat-icon>check</mat-icon>
              {{
                (submitting() ? 'internet.signup.submitting' : 'internet.signup.confirm')
                  | transloco
              }}
            </button>
          </div>
        </div>
      }

      @if (step() === 'done') {
        <div class="wizard-panel confirmation-panel" role="status" data-testid="signup-step-done">
          <mat-icon class="done-icon">check_circle</mat-icon>
          @if (mode() === 'portal') {
            <h3>{{ 'internet.signup.portalSuccessTitle' | transloco }}</h3>
            <p>{{ 'internet.signup.portalSuccessDesc' | transloco }}</p>
            @if (result(); as res) {
              <ul class="confirmation-details">
                <li>
                  {{ 'internet.signup.statusLabel' | transloco }}:
                  <strong>{{ 'internet.signup.statusPending' | transloco }}</strong>
                </li>
                <li>
                  {{ 'internet.signup.coverageLabel' | transloco }}:
                  <strong>
                    {{
                      (res.coverage === 'covered'
                        ? 'internet.signup.coverageCoveredShort'
                        : 'internet.signup.coverageManualShort') | transloco
                    }}
                  </strong>
                </li>
                @if (res.workOrderUUID) {
                  <li>
                    {{ 'internet.signup.installationOrderLabel' | transloco }}:
                    <code>{{ res.workOrderUUID }}</code>
                  </li>
                }
              </ul>
            }
            <div class="wizard-actions">
              <button
                matButton="filled"
                type="button"
                data-testid="wizard-done-btn"
                (click)="cancelled.emit()"
              >
                {{ 'internet.signup.backToInternet' | transloco }}
              </button>
            </div>
          } @else {
            <h3>{{ 'internet.signup.publicSuccessTitle' | transloco }}</h3>
            <p data-testid="public-success-message">
              {{ 'internet.signup.publicSuccessDesc' | transloco }}
            </p>
            <div class="wizard-actions">
              <a matButton="filled" routerLink="/auth/login">
                {{ 'internet.signup.goToLogin' | transloco }}
              </a>
            </div>
          }
        </div>
      }
    </section>
  `,
  styles: `
    .signup-wizard {
      display: grid;
      gap: 16px;
      padding: 20px;
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: 12px;
      background: var(--mat-sys-surface);
    }
    .wizard-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
    }
    .wizard-header h2 {
      margin: 0;
      font-size: 20px;
    }
    .wizard-header p {
      margin: 4px 0 0;
      color: var(--mat-sys-on-surface-variant);
    }
    .wizard-steps {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .wizard-steps li {
      display: flex;
      align-items: center;
      gap: 8px;
      color: var(--mat-sys-on-surface-variant);
      font-size: 14px;
    }
    .wizard-steps li.active {
      color: var(--mat-sys-primary);
      font-weight: 600;
    }
    .wizard-steps li.done {
      color: var(--mat-sys-on-surface);
    }
    .step-num {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 24px;
      height: 24px;
      border-radius: 50%;
      border: 1px solid currentColor;
      font-size: 12px;
    }
    .plans-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
      gap: 16px;
    }
    .plan-card {
      display: grid;
      gap: 10px;
      padding: 16px;
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: 10px;
    }
    .plan-card.selected {
      border-color: var(--mat-sys-primary);
      box-shadow: 0 0 0 1px var(--mat-sys-primary);
    }
    .plan-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
    }
    .plan-head h3 {
      margin: 0;
      font-size: 16px;
    }
    .tech-badge {
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 12px;
      background: var(--mat-sys-primary-container);
      color: var(--mat-sys-on-primary-container);
    }
    .plan-speed {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 14px;
    }
    .plan-price strong {
      font-size: 22px;
    }
    .plan-meta {
      margin: 0;
      padding-left: 18px;
      font-size: 13px;
      color: var(--mat-sys-on-surface-variant);
    }
    .selected-plan-summary {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      padding: 10px 12px;
      margin-bottom: 12px;
      border-radius: 8px;
      background: var(--mat-sys-surface-container);
    }
    .form-section {
      border: 0;
      margin: 0 0 12px;
      padding: 0;
    }
    .form-section legend {
      font-weight: 600;
      margin-bottom: 10px;
    }
    .form-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }
    .full-span {
      grid-column: 1 / -1;
    }
    .hp-field {
      position: absolute;
      left: -9999px;
      opacity: 0;
      height: 0;
      overflow: hidden;
    }
    .coverage-banner {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 12px;
      border-radius: 8px;
      margin-bottom: 12px;
      background: var(--mat-sys-surface-container);
    }
    .coverage-banner.covered {
      border-left: 4px solid #16a34a;
    }
    .coverage-banner.manual {
      border-left: 4px solid #d97706;
    }
    .contract-box {
      display: grid;
      gap: 8px;
      margin-bottom: 12px;
    }
    .contract-meta {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
    }
    .contract-body {
      margin: 0;
      padding: 14px;
      max-height: 280px;
      overflow: auto;
      white-space: pre-wrap;
      font-family: inherit;
      font-size: 13px;
      line-height: 1.5;
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: 8px;
      background: var(--mat-sys-surface-container-lowest);
    }
    .wizard-actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 10px;
      margin-top: 12px;
    }
    .form-error {
      color: var(--mat-sys-error);
      font-size: 13px;
      margin: 8px 0 0;
    }
    .confirmation-panel {
      display: grid;
      gap: 10px;
      justify-items: start;
    }
    .done-icon {
      font-size: 36px;
      width: 36px;
      height: 36px;
      color: #16a34a;
    }
    .confirmation-details {
      margin: 0;
      padding-left: 18px;
    }
    @media (max-width: 600px) {
      .form-grid {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class IspSignupWizardComponent implements OnInit {
  private readonly signupService = inject(IspSignupService);

  readonly mode = input<IspSignupMode>('portal');
  readonly completed = output<IspSignupResult | undefined>();
  readonly cancelled = output<void>();

  readonly step = signal<IspSignupStep>('plan');
  readonly stepIndex = computed(() => {
    const order: IspSignupStep[] = ['plan', 'address', 'contract', 'done'];
    return order.indexOf(this.step());
  });

  readonly plans = signal<IspSignupPlan[]>([]);
  readonly loadingPlans = signal(false);
  readonly plansErrorKey = signal<string | null>(null);
  readonly selectedPlan = signal<IspSignupPlan | null>(null);

  readonly customerName = signal('');
  readonly customerDocument = signal('');
  readonly customerEmail = signal('');
  readonly customerPhone = signal('');
  readonly honeypot = signal('');

  readonly zip = signal('');
  readonly street = signal('');
  readonly number = signal('');
  readonly complement = signal('');
  readonly district = signal('');
  readonly city = signal('');
  readonly state = signal('');

  readonly checkingCoverage = signal(false);
  readonly coverageResult = signal<IspSignupCoverageResult | null>(null);
  readonly addressErrorKey = signal<string | null>(null);

  readonly contract = signal<IspSignupContract | null>(null);
  readonly loadingContract = signal(false);
  readonly contractErrorKey = signal<string | null>(null);
  readonly accepted = signal(false);

  readonly submitting = signal(false);
  readonly submitErrorKey = signal<string | null>(null);
  readonly result = signal<IspSignupResult | null>(null);

  private idempotencyKey: string | null = null;

  readonly speed = speedLabel;
  readonly formatPrice = formatSignupPrice;

  ngOnInit(): void {
    void this.loadPlans();
  }

  async loadPlans(): Promise<void> {
    this.loadingPlans.set(true);
    this.plansErrorKey.set(null);
    try {
      const items = await this.signupService.listPlans(this.mode());
      this.plans.set(items);
    } catch (err) {
      this.plansErrorKey.set(mapIspSignupErrorKey(err, 'internet.signup.errors.plansLoadFailed'));
    } finally {
      this.loadingPlans.set(false);
    }
  }

  selectPlan(plan: IspSignupPlan): void {
    if (this.selectedPlan()?.planUUID !== plan.planUUID) {
      this.selectedPlan.set(plan);
      this.coverageResult.set(null);
      this.contract.set(null);
      this.accepted.set(false);
      this.idempotencyKey = null;
    }
    this.step.set('address');
  }

  onZipChange(value: string): void {
    this.zip.set(formatZipMask(value));
  }

  onLocalityChange(field: 'city' | 'state', value: string): void {
    if (field === 'city') {
      this.city.set(value);
    } else {
      this.state.set(value.toUpperCase().slice(0, 2));
    }
    this.coverageResult.set(null);
    this.idempotencyKey = null;
  }

  async checkCoverage(): Promise<boolean> {
    const plan = this.selectedPlan();
    const address = this.validateAddressFields();
    if (!plan || !address) {
      return false;
    }
    this.checkingCoverage.set(true);
    this.addressErrorKey.set(null);
    try {
      const res = await this.signupService.checkCoverage(
        this.mode(),
        address,
        plan.planUUID,
      );
      this.coverageResult.set(res);
      return true;
    } catch (err) {
      this.addressErrorKey.set(mapIspSignupErrorKey(err, 'internet.signup.errors.coverageFailed'));
      return false;
    } finally {
      this.checkingCoverage.set(false);
    }
  }

  async proceedToContract(): Promise<void> {
    const address = this.validateStepTwo();
    if (!address) {
      return;
    }
    if (!this.coverageResult()) {
      const ok = await this.checkCoverage();
      if (!ok) return;
    }
    const plan = this.selectedPlan();
    if (!plan) return;

    this.step.set('contract');
    await this.loadContract(plan.planUUID);
  }

  async loadContract(planUUID: string): Promise<void> {
    this.loadingContract.set(true);
    this.contractErrorKey.set(null);
    this.submitErrorKey.set(null);
    this.contract.set(null);
    this.accepted.set(false);
    try {
      const doc = await this.signupService.getPlanContract(this.mode(), planUUID);
      this.contract.set(doc);
    } catch (err) {
      this.contractErrorKey.set(
        mapIspSignupErrorKey(err, 'internet.signup.errors.contractLoadFailed'),
      );
    } finally {
      this.loadingContract.set(false);
    }
  }

  async submit(): Promise<void> {
    if (this.submitting()) return;
    const plan = this.selectedPlan();
    const doc = this.contract();
    const address = this.validateStepTwo();
    if (!plan || !doc || !address) return;
    if (!this.accepted()) {
      this.submitErrorKey.set('internet.signup.errors.acceptanceRequired');
      return;
    }

    this.submitting.set(true);
    this.submitErrorKey.set(null);
    if (!this.idempotencyKey) {
      this.idempotencyKey = generateIdempotencyKey();
    }

    try {
      if (this.mode() === 'portal') {
        const res = await this.signupService.submitPortalSignup(
          {
            planUUID: plan.planUUID,
            address,
            acceptanceHash: doc.hash,
          },
          this.idempotencyKey,
        );
        this.result.set(res);
        this.step.set('done');
        this.completed.emit(res);
      } else {
        await this.signupService.submitPublicSignup(
          {
            customer: {
              name: this.customerName().trim(),
              document: normalizeDocumentDigits(this.customerDocument()),
              email: this.customerEmail().trim(),
              phone: normalizePhoneDigits(this.customerPhone()),
            },
            planUUID: plan.planUUID,
            address,
            acceptanceHash: doc.hash,
            website: this.honeypot(),
          },
          this.idempotencyKey,
        );
        this.result.set(null);
        this.step.set('done');
        this.completed.emit(undefined);
      }
    } catch (err) {
      this.submitErrorKey.set(mapIspSignupErrorKey(err, 'internet.signup.errors.submitFailed'));
    } finally {
      this.submitting.set(false);
    }
  }

  private validateAddressFields(): IspSignupAddress | null {
    const street = this.street().trim();
    const number = this.number().trim();
    const complement = this.complement().trim();
    const district = this.district().trim();
    const city = this.city().trim();
    const state = this.state().trim().toUpperCase();
    const zipDigits = normalizeZipDigits(this.zip());

    if (!street || !number || !district || !city || !isValidStateCode(state) || !isValidZip(zipDigits)) {
      this.addressErrorKey.set('internet.signup.errors.invalidAddress');
      return null;
    }
    this.addressErrorKey.set(null);
    return {
      street,
      number,
      ...(complement ? { complement } : {}),
      district,
      city,
      state,
      zip: zipDigits,
    };
  }

  private validateStepTwo(): IspSignupAddress | null {
    if (this.mode() === 'public') {
      if (
        !this.customerName().trim() ||
        !isValidCpfOrCnpj(this.customerDocument()) ||
        !isValidEmail(this.customerEmail()) ||
        !isValidPhone(this.customerPhone())
      ) {
        this.addressErrorKey.set('internet.signup.errors.invalidCustomer');
        return null;
      }
    }
    return this.validateAddressFields();
  }
}
