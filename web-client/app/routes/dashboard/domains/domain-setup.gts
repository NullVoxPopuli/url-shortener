import Component from '@glimmer/component';
import { registerDestructor } from '@ember/destroyable';

import { Button, Timeline } from 'nvp.ui';

import type Owner from '@ember/owner';
import type { CustomDomain } from '#app/data/types';

function isMissing(domain: CustomDomain, wasChecked: boolean) {
  return wasChecked && !domain.isDnsVerified;
}

interface Signature {
  Args: {
    domain: CustomDomain;
    isWorking: boolean;
    /** Whether a check ran on this domain since the page opened. */
    wasChecked: boolean;
    onCheck: (domain: CustomDomain) => unknown;
    /** Milliseconds between automatic checks. */
    autoCheckEvery: number;
    onAutoCheck: (domain: CustomDomain) => unknown;
  };
}

export class DomainSetup extends Component<Signature> {
  constructor(owner: Owner, args: Signature['Args']) {
    super(owner, args);

    const timer = setInterval(() => {
      if (document.hasFocus()) this.args.onAutoCheck(this.args.domain);
    }, this.args.autoCheckEvery);

    registerDestructor(this, () => clearInterval(timer));
  }

  <template>
    <section class="domain-setup">
      <h3>Set up {{@domain.hostname}}</h3>

      <Timeline @horizontal={{true}} class="steps" as |Step|>
        <Step @status="complete" @indicator="✓">
          <strong>Domain added</strong>
          <span>Done</span>
        </Step>

        {{#if @domain.isDnsVerified}}
          <Step @status="complete" @indicator="✓">
            <strong>DNS record</strong>
            <span>Done</span>
          </Step>
          <Step @status="current" @indicator="3">
            <strong>Certificate</strong>
            <span>In progress, up to an hour</span>
          </Step>
        {{else}}
          {{#if (isMissing @domain @wasChecked)}}
            <Step @status="current" @indicator="!" class="missing">
              <strong>DNS record</strong>
              <span role="status">Not found yet</span>
            </Step>
          {{else}}
            <Step @status="current" @indicator="2">
              <strong>DNS record</strong>
              <span>Add the record below</span>
            </Step>
          {{/if}}
          <Step @status="incomplete" @indicator="3">
            <strong>Certificate</strong>
            <span>Starts after DNS</span>
          </Step>
        {{/if}}

        <Step @status="incomplete" @indicator="4">
          <strong>Ready</strong>
          <span>Links can use the domain</span>
        </Step>
      </Timeline>

      {{#unless @domain.isDnsVerified}}
        <p>Add this record where you manage the DNS for the domain:</p>
        <dl>
          <dt>Type</dt>
          <dd><code>CNAME</code></dd>
          <dt>Name</dt>
          <dd><code>{{@domain.hostname}}</code></dd>
          <dt>Target</dt>
          <dd><code>{{@domain.cnameTarget}}</code></dd>
        </dl>
        <p class="muted">
          On Cloudflare, set the record to "DNS only". A new record can take time to appear.
        </p>
      {{/unless}}

      <p class="muted">This page checks the setup every 30 seconds while it has focus.</p>

      <Button @disabled={{if @isWorking "Working..."}} @onClick={{fn @onCheck @domain}}>
        Check setup
      </Button>
    </section>

    <style scoped>
      .domain-setup {
        margin-top: var(--gap-3);
      }

      .domain-setup h3 {
        margin: 0 0 var(--gap-3);
        font-size: 1rem;
      }

      .steps {
        overflow-x: auto;
        margin-bottom: var(--gap-3);
      }

      .steps span {
        font-size: 0.8rem;
        opacity: 0.7;
      }

      .missing {
        --timeline-current-color: var(--color-danger);
      }

      .domain-setup dl {
        display: grid;
        grid-template-columns: max-content 1fr;
        gap: var(--gap-2) var(--gap-3);
      }

      .domain-setup dd {
        margin: 0;
        overflow-wrap: anywhere;
      }

      .muted {
        opacity: 0.7;
      }
    </style>
  </template>
}
