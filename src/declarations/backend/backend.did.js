export const idlFactory = ({ IDL }) => {
  const AllowSigningResponse = IDL.Record({
    'allowance_refreshed' : IDL.Bool,
    'message' : IDL.Opt(IDL.Text),
    'ready' : IDL.Bool,
  });
  const WalletError = IDL.Variant({
    'Internal' : IDL.Text,
    'Paused' : IDL.Null,
    'InvalidInput' : IDL.Text,
    'Forbidden' : IDL.Null,
    'Unimplemented' : IDL.Record({
      'network' : IDL.Text,
      'operation' : IDL.Text,
    }),
  });
  const Result = IDL.Variant({
    'Ok' : AllowSigningResponse,
    'Err' : WalletError,
  });
  const AddressResponse = IDL.Record({
    'network' : IDL.Text,
    'message' : IDL.Opt(IDL.Text),
    'address' : IDL.Text,
    'key_name' : IDL.Opt(IDL.Text),
    'public_key_hex' : IDL.Opt(IDL.Text),
  });
  const Result_1 = IDL.Variant({ 'Ok' : AddressResponse, 'Err' : WalletError });
  const ServiceInfo = IDL.Record({
    'owner' : IDL.Opt(IDL.Principal),
    'note' : IDL.Opt(IDL.Text),
    'version' : IDL.Text,
    'caller' : IDL.Principal,
    'paused' : IDL.Bool,
  });
  const WalletNetworkInfo = IDL.Record({ 'id' : IDL.Text });
  return IDL.Service({
    'allow_signing' : IDL.Func([], [Result], []),
    'arbitrum_request_address' : IDL.Func([], [Result_1], []),
    'avalanche_request_address' : IDL.Func([], [Result_1], []),
    'base_request_address' : IDL.Func([], [Result_1], []),
    'bsc_request_address' : IDL.Func([], [Result_1], []),
    'ethereum_request_address' : IDL.Func([], [Result_1], []),
    'okx_request_address' : IDL.Func([], [Result_1], []),
    'optimism_request_address' : IDL.Func([], [Result_1], []),
    'polygon_request_address' : IDL.Func([], [Result_1], []),
    'sepolia_request_address' : IDL.Func([], [Result_1], []),
    'service_info' : IDL.Func([], [ServiceInfo], ['query']),
    'wallet_networks' : IDL.Func([], [IDL.Vec(WalletNetworkInfo)], ['query']),
    'whoami' : IDL.Func([], [IDL.Principal], ['query']),
  });
};
export const init = ({ IDL }) => { return []; };
