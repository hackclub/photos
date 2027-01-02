import SiteLayout from "./(site)/layout";
import NotFound from "./(site)/not-found";

/** Addresses nobody knows. They still get the top bar. */
export default function Unknown() {
  return (
    <SiteLayout>
      <NotFound />
    </SiteLayout>
  );
}
