export function locationsFromJobs(
 jobs:{id:string;client_id:string;site_name?:string|null;title?:string|null;status?:string|null;project_status?:string|null}[],
 clients:{id:string;name:string;is_active?:boolean|null}[]
){
 const byId=new Map(clients.map(client=>[client.id,client]));
 return jobs.flatMap(job=>{
  const client=byId.get(job.client_id);
  if(!client)return [];
  const project=String(job.project_status||job.status||'');
  return [{
   id:job.id,
   client_id:client.id,
   client_name:client.name,
   client_active:client.is_active!==false,
   site_name:job.site_name||job.title||'Талбай',
   project_active:project==='planned'||project==='active'||project==='in_progress'
  }];
 });
}
