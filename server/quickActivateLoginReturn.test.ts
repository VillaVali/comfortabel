import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {describe,expect,it} from 'vitest';
import {safeLoginReturn} from '../shared/loginReturn';

describe('Quick Activate assisted login return',()=>{
  it('accepts only the exact navigation path without granting staff access',()=>{
    expect(safeLoginReturn('/activeer/begeleid')).toBe('/activeer/begeleid');
    const source=readFileSync(resolve(import.meta.dirname,'../client/src/pages/QuickActivate.tsx'),'utf8');
    expect(source).toContain('href="/login?next=%2Factiveer%2Fbegeleid"');
    expect(source).toContain('await getAssistedSession(controller.signal)');
    expect(source).toContain('assisted && !staffAllowed');
  });
  for(const path of ['https://evil.invalid/activeer/begeleid','//evil.invalid/activeer/begeleid','/activeer/begeleid?staffId=1','/activeer/begeleid#token=bad','/activeer/begeleid/','/activeer/begeleid\\',' /activeer/begeleid','/activeer/begeleid\n','/activeer/bevestigen']){
    it('rejects unsafe or wider return: '+JSON.stringify(path),()=>expect(safeLoginReturn(path)).toBeNull());
  }
  it('preserves the existing payment and inspection return contracts',()=>{
    expect(safeLoginReturn('/abonnementen/bedankt?woning=17')).toBe('/abonnementen/bedankt?woning=17');
    expect(safeLoginReturn('/mijn/woning/13/inspecties/7?bevinding=V1')).toBe('/mijn/woning/13/inspecties/7?bevinding=V1');
  });
});
