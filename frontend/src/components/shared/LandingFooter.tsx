import Image from 'next/image';

export function LandingFooter() {
  return (
    <footer className="lfc">
      <div className="lfc-inner">
        <div className="lfc-brand">
          <Image src="/logo-light.png" alt="tradeaccord" width={52} height={52} className="lfc-logo-img logo-for-light" />
          <Image src="/logo-dark.png"  alt="tradeaccord" width={52} height={52} className="lfc-logo-img logo-for-dark" />
          <p className="lfc-tagline">
            AI-powered B2B trade platform.<br />
            From RFQ to settlement, automated.
          </p>
        </div>

        <div className="lfc-team">
          <div className="lfc-team-label">Local edition maintained by</div>
          <div className="lfc-devs">
            <div className="lfc-dev">
              <div className="lfc-dev-name">Kesav</div>
            </div>
          </div>
        </div>
      </div>

      <div className="lfc-bottom">
        <span>tradeaccord &middot; Kesav edition</span>
      </div>
    </footer>
  );
}
