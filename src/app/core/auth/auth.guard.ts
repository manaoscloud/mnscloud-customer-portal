import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { sanitizeReturnUrl } from './return-url';

export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (auth.isLoggedIn()) return true;
  const returnUrl = sanitizeReturnUrl(state?.url);
  return router.createUrlTree(
    ['/auth/login'],
    returnUrl ? { queryParams: { returnUrl } } : undefined,
  );
};
