const LOGIN = /^[A-Za-z0-9-]{1,39}$/;

export function isGitHubLogin(login: string): boolean {
  return LOGIN.test(login);
}
