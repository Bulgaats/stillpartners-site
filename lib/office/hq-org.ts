import type {HqRoomId} from './hq-types';

export type HqAgentRole='owner'|'ceo'|'lead'|'collector'|'preparer'|'verifier'|'auditor'|'filer';
export type HqDepartmentId='hr'|'ops'|'finance'|'sales'|'audit';

export type HqAgent={
 id:string;
 name:string;
 role:HqAgentRole;
 department:HqRoomId|'owner';
 duty:string;
};

export const HQ_OWNER={id:'owner',name:'Owner · Enkhbulgan / Булгаа',role:'owner' as const,department:'owner' as const,duty:'Sets objectives and approves payments, external messages and deletions.'};

export const HQ_DEPARTMENTS:HqDepartmentId[]=['hr','ops','finance','sales','audit'];

export const HQ_ARCHIVE_FOLDERS=['Company','HR','Operations','Finance'] as const;

export const HQ_AGENTS:HqAgent[]=[
 HQ_OWNER,
 {id:'ceo',name:'AI CEO',role:'ceo',department:'ceo',duty:'Төлөвлөж, эрэмбэлж, хуваарилна. Эзэмшигчид тайлагнана.'},
 {id:'hr-lead',name:'Хүний нөөцийн ахлагч',role:'lead',department:'hr',duty:'Гэрээт, индукц, дуусах баримтыг удирдана.'},
 {id:'hr-collect',name:'Хүний нөөцийн цуглуулагч',role:'collector',department:'hr',duty:'Ажилтан, индукц, гэрчилгээ, баримт цуглуулна.'},
 {id:'hr-prepare',name:'Хүний нөөцийн бэлтгэгч',role:'preparer',department:'hr',duty:'Индукцийн анхааруулга бэлдэнэ. Талбай эхлэхийг зогсоохгүй.'},
 {id:'hr-verify',name:'Хүний нөөцийн шалгагч',role:'verifier',department:'hr',duty:'Үйл ажиллагаа руу дамжуулахаас өмнө нотолгоог шалгана.'},
 {id:'ops-lead',name:'Үйл ажиллагааны ахлагч',role:'lead',department:'ops',duty:'Талбай, өдрийн цаг, Санхүү рүү баталгаажсан дамжуулалтыг удирдана.'},
 {id:'ops-collect',name:'Үйл ажиллагааны цуглуулагч',role:'collector',department:'ops',duty:'Ажлын бүртгэл, талбай, байршлыг цуглуулна.'},
 {id:'ops-prepare',name:'Үйл ажиллагааны бэлтгэгч',role:'preparer',department:'ops',duty:'Цаг болон 10ц = 1т тооцоог бэлдэнэ. Өдрийн цагийн архив устахгүй.'},
 {id:'ops-verify',name:'Үйл ажиллагааны шалгагч',role:'verifier',department:'ops',duty:'Санхүү нэхэмжлэхээс өмнө батлагдсан цагийг шалгана.'},
 {id:'fin-lead',name:'Санхүүгийн ахлагч',role:'lead',department:'finance',duty:'Гэрээт төлбөр, харилцагчийн нэхэмжлэх, төлбөрийн нотолгоог удирдана.'},
 {id:'fin-collect',name:'Санхүүгийн цуглуулагч',role:'collector',department:'finance',duty:'Инвойс, төлбөрийн үйл явдал, инвойс имэйл цуглуулна.'},
 {id:'fin-prepare',name:'Санхүүгийн бэлтгэгч',role:'preparer',department:'finance',duty:'Төлбөр болон нэхэмжлэхийн багц бэлдэнэ. Төлөх, илгээхгүй.'},
 {id:'fin-verify',name:'Санхүүгийн шалгагч',role:'verifier',department:'finance',duty:'Илгээсэн, шилжүүлэг, банкны орлогыг тусад нь шалгана.'},
 {id:'sales-lead',name:'Борлуулалтын ахлагч',role:'lead',department:'sales',duty:'Шинэ ажил, харилцагч, яаралтай багийн хүсэлтийг хайна.'},
 {id:'sales-collect',name:'Борлуулалтын цуглуулагч',role:'collector',department:'sales',duty:'Тендер, лийд, идэвхтэй харилцагчийг цуглуулна.'},
 {id:'sales-prepare',name:'Борлуулалтын бэлтгэгч',role:'preparer',department:'sales',duty:'Дараагийн ноорог бэлдэнэ. Гадаад мессеж эзэмшигчийн зөвшөөрөлтэй.'},
 {id:'sales-verify',name:'Борлуулалтын шалгагч',role:'verifier',department:'sales',duty:'Эзэмшигчийн хяналтаас өмнө лийдийн нотолгоог шалгана.'},
 {id:'audit-lead',name:'Хараат бус аудитын ахлагч',role:'auditor',department:'audit',duty:'Албадын үр дүнг эх нотолгоотой тулгаж эзэмшигчид тайлагнана.'},
 {id:'audit-collect',name:'Аудитын цуглуулагч',role:'collector',department:'audit',duty:'Аудитын бүртгэл болон зөрчлийн тугийг цуглуулна.'},
 {id:'audit-verify',name:'Аудитын шалгагч',role:'verifier',department:'audit',duty:'Албадын мэдэгдсэн үр дүнг бие даан шалгана.'},
 {id:'archive-company',name:'Компанийн бүртгэл',role:'filer',department:'archive',duty:'Компанийн хавтсанд хадгална. Архив бол шүүгээ, алба биш.'},
 {id:'archive-hr',name:'Хүний нөөцийн бүртгэл',role:'filer',department:'archive',duty:'Хүний нөөцийн хавтсанд хадгална.'},
 {id:'archive-ops',name:'Үйл ажиллагааны бүртгэл',role:'filer',department:'archive',duty:'Үйл ажиллагааны хавтсанд хадгална. Өдрийн цагийн архив устахгүй.'},
 {id:'archive-finance',name:'Санхүүгийн бүртгэл',role:'filer',department:'archive',duty:'Санхүүгийн хавтсанд хадгална. Инвойс зөвхөн төлөгдсөн үед нэг удаа архивлана.'}
];

export function agentsFor(department:HqRoomId|'owner'){
 return HQ_AGENTS.filter(agent=>agent.department===department);
}

export function isDepartment(id:string):id is HqDepartmentId{
 return (HQ_DEPARTMENTS as string[]).includes(id);
}
