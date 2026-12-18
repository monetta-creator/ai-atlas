import { ScreenMark } from '@/components/BrandMark';
import { ButtonLink } from '@/components/ui';

// Every unknown address, and every notFound() inside a page.
export default function NotFound() {
  return (
    <section className="wrap lost">
      <title>Page not found · Halftone</title>
      <ScreenMark className="lost__mark" />
      <h1>There is no page here</h1>
      <p>The link may be old, or the page may need an access key.</p>
      <div className="lost__go">
        <ButtonLink href="/" variant="primary">Go to Halftone</ButtonLink>
        <ButtonLink href="/login">Sign In</ButtonLink>
      </div>
    </section>
  );
}
