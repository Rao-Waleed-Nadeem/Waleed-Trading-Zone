export class ProviderSymbolNotFoundError extends Error {
  readonly provider: string;
  readonly symbol: string;

  constructor(provider: string, symbol: string, message?: string) {
    super(message ?? `${provider}: symbol "${symbol}" was not found`);
    this.name = "ProviderSymbolNotFoundError";
    this.provider = provider;
    this.symbol = symbol;
  }
}
