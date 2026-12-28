export function hqApiAuthStatus(session:{profile:{role:string;is_active:boolean}}|null){
 if(!session)return 401;
 if(session.profile.role!=='admin'||!session.profile.is_active)return 403;
 return 200;
}
