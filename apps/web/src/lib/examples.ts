export type Example = { label: string; input: string };

export const examples: Example[] = [
  {
    label: "JSON sent as a form (415)",
    input: `curl -X POST https://api.example.com/v1/users \\
  -d '{"name":"Ada","email":"ada@example.com"}'

HTTP/1.1 415 Unsupported Media Type
Content-Type: application/json

{"error":"unsupported_media_type","message":"Content-Type must be application/json"}`,
  },
  {
    label: "Expired token (401)",
    input: `curl https://api.example.com/v1/me \\
  -H 'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkFkYSIsImV4cCI6MTcwMDAwMDAwMH0.c2lnbmF0dXJl'

HTTP/1.1 401 Unauthorized
WWW-Authenticate: Bearer error="invalid_token", error_description="The token expired"
Content-Type: application/json

{"error":"invalid_token"}`,
  },
  {
    label: "HTML error page (502)",
    input: `curl -H 'Accept: application/json' https://api.example.com/v1/orders

HTTP/1.1 502 Bad Gateway
Content-Type: text/html

<html><head><title>502 Bad Gateway</title></head><body><center><h1>502 Bad Gateway</h1></center><hr><center>nginx</center></body></html>`,
  },
];
