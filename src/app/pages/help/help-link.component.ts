import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe } from '@jsverse/transloco';

@Component({
  selector: 'mcp-help-link',
  imports: [RouterLink, MatIconModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a
      class="help-link"
      [routerLink]="['/help', slug()]"
      [attr.data-testid]="'help-link-' + slug()"
    >
      <mat-icon>help_outline</mat-icon>
      <span>
        {{ 'internet.helpAction' | transloco }}:
        {{ topicKey() | transloco }}
      </span>
    </a>
  `,
  styles: `
    .help-link {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 13px;
      font-weight: 500;
      color: var(--mat-sys-primary);
      text-decoration: none;
    }
    .help-link:hover {
      text-decoration: underline;
    }
    .help-link mat-icon {
      font-size: 18px;
      width: 18px;
      height: 18px;
    }
  `,
})
export class HelpLinkComponent {
  readonly slug = input.required<string>();
  readonly topicKey = input.required<string>();
}
