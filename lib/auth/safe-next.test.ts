import {describe,expect,it} from 'vitest';
import {safeInternalPath} from './safe-next';

describe('safeInternalPath',()=>{
 it('keeps same-origin office paths and rejects open redirects',()=>{
  expect(safeInternalPath('/office/hq','/office')).toBe('/office/hq');
  expect(safeInternalPath('/office/hq?tab=1','/office')).toBe('/office/hq?tab=1');
  expect(safeInternalPath('https://evil.example/office/hq','/office')).toBe('/office');
  expect(safeInternalPath('//evil.example','/office')).toBe('/office');
  expect(safeInternalPath('/\\evil','/office')).toBe('/office');
  expect(safeInternalPath('office/hq','/office')).toBe('/office');
 });
});
