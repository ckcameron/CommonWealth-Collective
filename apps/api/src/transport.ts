import {createSecureContext} from 'node:tls'

// Leave classical interoperability explicit until every managed peer can negotiate ML-KEM.
export function databaseTLS(ca:string,strict:boolean) {
  const ecdhCurve=strict?'X25519MLKEM768':'X25519MLKEM768:X25519:prime256v1:secp384r1'
  const options={ca,rejectUnauthorized:true,minVersion:strict?'TLSv1.3' as const:'TLSv1.2' as const,ecdhCurve}
  // An unsupported groups list must fail at startup instead of silently downgrading.
  createSecureContext(options)
  return options
}
