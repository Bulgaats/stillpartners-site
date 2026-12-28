import {cloudConfig,gmailConfig} from './cloud/config';
import type {HqCapability} from './hq-board';
import {emptyHqCostUsage,hqAiMode,hqCostCaps} from './hq-cost';
import {getPerthIsoDate} from '@/lib/operations/dates';

export function hqCapability(env:NodeJS.ProcessEnv=process.env,usage=emptyHqCostUsage(getPerthIsoDate()),synthetic=false):HqCapability{
 const cloud=cloudConfig(env);
 const mail=gmailConfig(env);
 const caps=hqCostCaps(env);
 const macAssistant=Boolean(env.SUPABASE_SERVICE_ROLE_KEY);
 const aiMode=hqAiMode(env,synthetic);
 if(cloud.enabled){
  return {cloudAi:true,macAssistant,hostedMail:mail.ready,status:'ready_cloud',missing:[],aiMode,caps,usage,note:`Cloud AI is configured (${cloud.model}). Caps: ${caps.dailyRequests} requests / ${caps.dailyMaxTokens} tokens / $${caps.dailyMaxUsd} per day. Payments, sends and deletions still need owner approval.`};
 }
 const missing=[...cloud.missing];
 if(env.OFFICE_CLOUD_ENABLED!=='true')missing.unshift('OFFICE_CLOUD_ENABLED=true');
 if(macAssistant){
  return {cloudAi:false,macAssistant:true,hostedMail:mail.ready,status:'waiting_mac',missing,aiMode,caps,usage,note:'Үүлэн AI унтраалттай / зардал хамгаалагдсан. HQ шууд Office бүртгэл цуглуулж, туршилтын мөчлөг ажиллуулж, Mac туслахыг дараалалд оруулна. CEO төлөвлөгөө зохиохгүй.'};
 }
 return {cloudAi:false,macAssistant:false,hostedMail:mail.ready,status:'needs_configuration',missing,aiMode,caps,usage,note:'AI горим унтраалттай / зардал хамгаалагдсан. OFFICE_CLOUD_ENABLED анхдагчаар false. Preview шалгалтад туршилтын мөчлөг нээлттэй. Дүрэмт шалгалт нь бие даасан AI биш.'};
}
