## Usage 

Links to `glimdown.com` and `repl.nvp.gg` need no account. Every other link needs an API key with the `links:write` scope. Create one in the dashboard under "API Keys".

### cURL

```bash
curl --header 'Content-Type: application/vnd.api+json' \
     --header 'Accept: application/vnd.api+json' \
     --header 'Authorization: Bearer nvp_...' \
     --data '{ "data": { "type": "link", "attributes": { "original": "https://your.domain.here/sub/path?query" } } }' \
     --request POST \
     https://api.nvp.gg/v1/links
```

### JavaScript

```js
const response = await fetch('https://api.nvp.gg/v1/links', {
  method: 'POST',
  headers: {
    Accept: 'application/vnd.api+json',
    'Content-Type': 'application/vnd.api+json',
    Authorization: 'Bearer nvp_...',
  },
  body: JSON.stringify({
    data: { type: 'link', attributes: { original: 'https://your.domain.here/sub/path?query' } },
  }),
});
const { data } = await response.json();

console.log(data.attributes.shortUrl);
```

## Development

Add to your `/etc/hosts` file

```bash
127.0.0.1 nvp.local
127.0.0.1 docs.nvp.local
127.0.0.1 app.nvp.local
127.0.0.1 api.nvp.local
```

If your system has apache2 by default,
```bash
cd ./config/apache2/
./install.sh
```

This sets up some VirtualHosts that require:
- the API to run on port 5001
- the SPA to run on part 5002


Note that because the router has some subdomain routing, we can't use localhost for dev,test,or prod 
