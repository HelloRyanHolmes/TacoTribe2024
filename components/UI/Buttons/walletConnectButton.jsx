"use client"

import { ConnectButton } from '@rainbow-me/rainbowkit';

import { useWalletMenu } from '../../WalletSession'
import styles from '../../WalletSession.module.css'

export const WalletConnectButton = () => {
  const open = useWalletMenu()
  return (
    <div className="flex">
    <ConnectButton.Custom>
      {({
        account,
        chain,

        openChainModal,
        openConnectModal,
        authenticationStatus,
        mounted,
      }) => {
        // Note: If your app doesn't use authentication, you
        // can remove all 'authenticationStatus' checks
        const ready = mounted && authenticationStatus !== 'loading';
        const connected =
          ready &&
          account &&
          chain &&
          (!authenticationStatus ||
            authenticationStatus === 'authenticated');
        return (
          <div
            {...(!ready && {
              'aria-hidden': true,
              'style': {
                opacity: 0,
                pointerEvents: 'none',
                userSelect: 'none',
              },
            })}
          >
            {(() => {
              if (!connected) {
                return (
                  <button onClick={openConnectModal} type="button" className='bg-yellow-400 border-2 border-black text-black rounded-full px-3 py-1 shadow-xl transform transition duration-300 ease-in-out shadow-black/30 hover:-translate-y-1 hover:bg-yellow-200'>
                    Connect Wallet
                  </button>
                );
              }
              const switchButton = (
                <button type="button" className={styles.switch} onClick={open}
                  title={account.address} aria-label={'Switch wallet, connected to ' + account.address}>
                  Switch wallet
                  <small>{account.address.slice(0,6)}…{account.address.slice(-4)}</small>
                </button>
              )
              if (chain.unsupported) {
                return <div className="flex items-center gap-1">
                  <button type="button" aria-label="Wrong network, switch to Polygon" onClick={openChainModal}
                    className="rounded-lg bg-red-700 text-white px-1 text-xs">Fix<br/>chain</button>
                  {switchButton}
                </div>
              }
              return (
                <div className='wallet-pair flex gap-3'>
                  <button
                    onClick={openChainModal}
                    style={{ display: 'flex', alignItems: 'center' }}
                    type="button"
                    aria-label='Select network' className='chain-button rounded-full'
                  >
                    {chain.hasIcon && (
                      <div
                        style={{
                          background: chain.iconBackground,
                          width: 38,
                          height: 38,
                          borderRadius: 999,
                          overflow: 'hidden',
                          marginRight: 0,
                        }}
                      >
                        {chain.iconUrl && (
                          <img
                            alt={chain.name ?? 'Chain icon'}
                            src={chain.iconUrl}
                            style={{ width: 38, height: 38 }}
                          />
                        )}
                      </div>
                    )}
                    {/* {chain.name} */}
                  </button>
                  {switchButton}
                </div>
              );
            })()}
          </div>
        );
      }}
    </ConnectButton.Custom>
    </div>
  );
};