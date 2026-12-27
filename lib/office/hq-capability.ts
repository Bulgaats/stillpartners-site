import {cloudConfig,gmailConfig} from './cloud/config';
import type {HqCapability} from './hq-board';

export function hqCapability(env:NodeJS.ProcessEnv=process.env):HqCapability{
 const cloud=cloudConfig(env);
 const mail=gmailConfig(env);
 const macAssistant=Boolean(env.SUPABASE_SERVICE_ROLE_KEY);
 if(cloud.enabled){
  return {cloudAi:true,macAssistant,hostedMail:mail.ready,status:'ready_cloud',missing:[],note:`Cloud AI is configured (${cloud.model}). HQ can ask the model to plan from live Office evidence. Payments, sends and deletions still need owner approval.`};
 }
 const missing=[...cloud.missing];
 if(env.OFFICE_CLOUD_ENABLED!=='true')missing.unshift('OFFICE_CLOUD_ENABLED=true');
 if(macAssistant){
  return {cloudAi:false,macAssistant:true,hostedMail:mail.ready,status:'waiting_mac',missing,note:'Cloud AI is not activated. HQ can collect live Office evidence and queue the existing Mac assistant. It will not invent a CEO plan.'};
 }
 return {cloudAi:false,macAssistant:false,hostedMail:mail.ready,status:'needs_configuration',missing,note:'AI CEO planning needs the existing cloud AI activation or Mac assistant. HQ can still show live collected evidence. Deterministic rules are not autonomous AI.'};
}
