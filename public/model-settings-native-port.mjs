export function createNativeModelSettingsPort({request,organization}){
 const path=()=>{
  const id=organization();if(typeof id!=='string'||!/^org_[a-z2-7]{20}$/.test(id))throw Error('Open the original office before reading model preferences.');
  return '/api/orgs/'+encodeURIComponent(id)+'/model-settings';
 };
 return {
  async read(){const response=await request('GET',path());if(!response?.modelSettings)throw Error('Current model preferences could not be read. Try again.');return response.modelSettings;},
  async save(input){const response=await request('PUT',path(),input);if(!response?.modelSettingsCommand)throw Error('The original model save receipt is unavailable. Check that same save.');return response.modelSettingsCommand;}
 };
}
