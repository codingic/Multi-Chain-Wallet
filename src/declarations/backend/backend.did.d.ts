import type { Principal } from '@dfinity/principal';
import type { ActorMethod } from '@dfinity/agent';
import type { IDL } from '@dfinity/candid';

export interface AddressResponse {
  'network' : string,
  'message' : [] | [string],
  'address' : string,
  'key_name' : [] | [string],
  'public_key_hex' : [] | [string],
}
export interface AllowSigningResponse {
  'allowance_refreshed' : boolean,
  'message' : [] | [string],
  'ready' : boolean,
}
export type Result = { 'Ok' : AllowSigningResponse } |
  { 'Err' : WalletError };
export type Result_1 = { 'Ok' : AddressResponse } |
  { 'Err' : WalletError };
export interface ServiceInfo {
  'owner' : [] | [Principal],
  'note' : [] | [string],
  'version' : string,
  'caller' : Principal,
  'paused' : boolean,
}
export type WalletError = { 'Internal' : string } |
  { 'Paused' : null } |
  { 'InvalidInput' : string } |
  { 'Forbidden' : null } |
  { 'Unimplemented' : { 'network' : string, 'operation' : string } };
export interface WalletNetworkInfo { 'id' : string }
export interface _SERVICE {
  'allow_signing' : ActorMethod<[], Result>,
  'arbitrum_request_address' : ActorMethod<[], Result_1>,
  'avalanche_request_address' : ActorMethod<[], Result_1>,
  'base_request_address' : ActorMethod<[], Result_1>,
  'bsc_request_address' : ActorMethod<[], Result_1>,
  'ethereum_request_address' : ActorMethod<[], Result_1>,
  'okx_request_address' : ActorMethod<[], Result_1>,
  'optimism_request_address' : ActorMethod<[], Result_1>,
  'polygon_request_address' : ActorMethod<[], Result_1>,
  'sepolia_request_address' : ActorMethod<[], Result_1>,
  'service_info' : ActorMethod<[], ServiceInfo>,
  'wallet_networks' : ActorMethod<[], Array<WalletNetworkInfo>>,
  'whoami' : ActorMethod<[], Principal>,
}
export declare const idlFactory: IDL.InterfaceFactory;
export declare const init: (args: { IDL: typeof IDL }) => IDL.Type[];
