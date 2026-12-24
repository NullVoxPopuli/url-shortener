import { Button } from 'nvp.ui';

import type { TOC } from '@ember/component/template-only';
import type { CustomDomain } from '#app/data/types';

export const DomainSetup: TOC<{
  Args: {
    domain: CustomDomain;
    isWorking: boolean;
    onCheck: (domain: CustomDomain) => unknown;
  };
}> = <template>
  <section class="domain-setup">
    <h3>Set up {{@domain.hostname}}</h3>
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
      On Cloudflare, set the record to "DNS only". The certificate can take up to an hour after the
      record is in place.
    </p>
    <Button @disabled={{if @isWorking "Working..."}} @onClick={{fn @onCheck @domain}}>
      Check setup
    </Button>
  </section>

  <style scoped>
    .domain-setup {
      margin-top: var(--gap-3);
    }

    .domain-setup h3 {
      margin: 0;
      font-size: 1rem;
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
</template>;
