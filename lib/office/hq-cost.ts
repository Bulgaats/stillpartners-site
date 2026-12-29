export type HqAiMode='off_cost_protected'|'synthetic_sandbox'|'cloud_ai';

export type HqCostUsage={
 day:string;
 requests:number;
 tokens:number;
 usd:number;
};

export type HqCostCaps={
 enabled:boolean;
 dailyRequests:number;
 dailyMaxTokens:number;
 dailyMaxUsd:number;
};

export const HQ_DEFAULT_DAILY_REQUESTS=8;
export const HQ_DEFAULT_DAILY_MAX_TOKENS=20000;
export const HQ_DEFAULT_DAILY_MAX_USD=1;
export const HQ_ESTIMATED_TOKENS_PER_CALL=4000;
export const HQ_ESTIMATED_USD_PER_1K_TOKENS=0.01;

export function hqCostCaps(env:NodeJS.ProcessEnv=process.env):HqCostCaps{
 const dailyRequests=Number(env.OFFICE_CLOUD_DAILY_REQUESTS??HQ_DEFAULT_DAILY_REQUESTS);
 const dailyMaxTokens=Number(env.OFFICE_CLOUD_DAILY_MAX_TOKENS??HQ_DEFAULT_DAILY_MAX_TOKENS);
 const dailyMaxUsd=Number(env.OFFICE_CLOUD_DAILY_MAX_USD??HQ_DEFAULT_DAILY_MAX_USD);
 return {
  enabled:env.OFFICE_CLOUD_ENABLED==='true',
  dailyRequests:Number.isInteger(dailyRequests)&&dailyRequests>0?dailyRequests:HQ_DEFAULT_DAILY_REQUESTS,
  dailyMaxTokens:Number.isFinite(dailyMaxTokens)&&dailyMaxTokens>0?dailyMaxTokens:HQ_DEFAULT_DAILY_MAX_TOKENS,
  dailyMaxUsd:Number.isFinite(dailyMaxUsd)&&dailyMaxUsd>0?dailyMaxUsd:HQ_DEFAULT_DAILY_MAX_USD
 };
}

export function emptyHqCostUsage(day:string):HqCostUsage{
 return {day,requests:0,tokens:0,usd:0};
}

export function hqAiMode(env:NodeJS.ProcessEnv=process.env,synthetic=false):HqAiMode{
 if(synthetic)return 'synthetic_sandbox';
 return env.OFFICE_CLOUD_ENABLED==='true'?'cloud_ai':'off_cost_protected';
}

export function assertHqCloudCallAllowed(usage:HqCostUsage,env:NodeJS.ProcessEnv=process.env,estimatedTokens=HQ_ESTIMATED_TOKENS_PER_CALL){
 const caps=hqCostCaps(env);
 if(!caps.enabled)throw new Error('Cloud AI is off. OFFICE_CLOUD_ENABLED defaults to false and no paid model call is allowed.');
 if(usage.requests>=caps.dailyRequests)throw new Error(`Daily cloud request cap reached (${caps.dailyRequests}).`);
 if(usage.tokens+estimatedTokens>caps.dailyMaxTokens)throw new Error(`Daily cloud token cap reached (${caps.dailyMaxTokens}).`);
 const estimatedUsd=usage.usd+(estimatedTokens/1000)*HQ_ESTIMATED_USD_PER_1K_TOKENS;
 if(estimatedUsd>caps.dailyMaxUsd)throw new Error(`Daily cloud USD cap reached (${caps.dailyMaxUsd}).`);
 return caps;
}

export function recordHqCloudCall(usage:HqCostUsage,tokens=HQ_ESTIMATED_TOKENS_PER_CALL):HqCostUsage{
 return {
  day:usage.day,
  requests:usage.requests+1,
  tokens:usage.tokens+tokens,
  usd:Number((usage.usd+(tokens/1000)*HQ_ESTIMATED_USD_PER_1K_TOKENS).toFixed(4))
 };
}
