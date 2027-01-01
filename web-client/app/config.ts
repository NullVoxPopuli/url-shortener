interface Config {
  environment: 'development' | 'production';
  locationType: 'history' | 'hash' | 'none' | 'auto';
  rootURL: string;
  apiUrl: string;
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
  apiUrl: import.meta.env.DEV ? 'http://links.nvp.local/api' : 'https://links.nvp.gg/api',
  docsUrl: '/docs',
  EmberENV: {},
  APP: {},
};

export default ENV;
