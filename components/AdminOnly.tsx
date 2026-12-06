import { publicParentFor } from '@/lib/nav';
import { ButtonLink, Empty } from '@/components/ui';

// The sessionless landing for an admin-only page now that the proxy is open
// by default: isAdmin() is still the real boundary (checked by the caller,
// lib/admin-gate.tsx's adminGate), this is just what a guest sees instead of
// a /login bounce. Links back to the nearest public leaf of the page's group.
export default function AdminOnly({ pathname, title }: { pathname: string; title: string }) {
  const parent = publicParentFor(pathname);
  return (
    <div className="wrap admin-only">
      <Empty
        icon="key"
        title={`${title} is for the Atlas's admins`}
        action={
          <div className="admin-only__actions">
            <ButtonLink href={parent.href} variant="primary">Back to {parent.label}</ButtonLink>
            <ButtonLink href="/login" variant="plain">Sign In</ButtonLink>
          </div>
        }
      >
        This page is part of the maintainer&apos;s desk and needs an admin session.
      </Empty>
    </div>
  );
}
