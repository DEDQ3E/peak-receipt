import { getWallets } from './wallet-standard.js';

export const registry = getWallets();

export function availableWallets() {
  const choices = [];
  for (const wallet of registry.get()) {
    const connect = wallet.features['standard:connect'];
    const signer = wallet.features['solana:signMessage'];
    if (!connect || !signer || !wallet.chains.some(chain => chain.startsWith('solana:'))) continue;
    choices.push({
      name:wallet.name,
      async connect() {
        const {accounts} = await connect.connect();
        const account = accounts.find(a => a.chains.some(c => c.startsWith('solana:')) && a.features.includes('solana:signMessage'));
        if (!account) throw new Error('Choose a Solana account that supports signing messages.');
        return {address:account.address, async sign(message) {
          const [result] = await signer.signMessage({account,message});
          return result.signature;
        }};
      },
      listen(fn) { return wallet.features['standard:events']?.on('change',change => {
        if (change.accounts) fn(change.accounts.map(a=>a.address));
      }); }
    });
  }
  for (const [name,provider] of [['Phantom',window.phantom?.solana],['Solflare',window.solflare],['Backpack',window.backpack?.solana]]) {
    if (!provider?.signMessage || !provider.connect || choices.some(w=>w.name.toLowerCase()===name.toLowerCase())) continue;
    choices.push({name,async connect(){
      const result = await provider.connect();
      const key = result?.publicKey || provider.publicKey;
      if (!key) throw new Error('Unlock your wallet and select a Solana account.');
      return {address:key.toString(),async sign(message){
        const result = await provider.signMessage(message,'utf8');
        return result.signature ?? result;
      }};
    },listen(fn){
      const changed = key => fn(key ? [key.toString()] : []);
      provider.on?.('accountChanged',changed);
      return () => provider.removeListener?.('accountChanged',changed);
    }});
  }
  return choices;
}
