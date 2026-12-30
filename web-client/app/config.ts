interface Config {
  environment: 'development' | 'production';
  locationType: 'history' | 'hash' | 'none' | 'auto';
  rootURL: string;
  apiOrigin: string;
  docsUrl: string;
  authOrigin: string;
  EmberENV?: Record<string, unknown>;
  APP: Record<string, unknown> & { rootElement?: string; autoboot?: boolean };
}

const ENV: Config = {
  environment: import.meta.env.DEV ? 'development' : 'production',
  rootURL: '/',
  locationType: 'history',
  authOrigin: import.meta.env.DEV ? 'http://nvp.local' : 'https://nvp.gg',
  apiOrigin: import.meta.env.DEV ? 'http://api.nvp.local' : 'https://api.nvp.gg',
  docsUrl: '/docs',
  EmberENV: {},
  APP: {},
};

export default ENV;
