import { TestBed } from '@angular/core/testing';
import { PLATFORM_ID, provideExperimentalZonelessChangeDetection } from '@angular/core';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { Store } from '@ngrx/store';
import { of, throwError } from 'rxjs';
import { AdminApiService } from './admin-api.service';
import { AdminOrder, canAdminCancel, canAdminDeliver, canAdminShip } from './admin-api.model';
import { USER_API_URL, PRODUCT_API_URL, ORDER_API_URL } from '../../core/config/api.config';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { AdminOrderDetailsComponent } from './admin-order-details/admin-order-details.component';
import { AdminInventoryComponent } from './admin-inventory/admin-inventory.component';
const U=USER_API_URL+'/admin',P=PRODUCT_API_URL+'/admin',O=ORDER_API_URL+'/admin';
const ok=(data:unknown)=>({success:true,message:'OK',data,errors:null});
const page=<T>(items:T[],totalCount=items.length,page=1,pageSize=10)=>({items,totalCount,page,pageSize});
const customer={id:7,name:'Test Customer',email:'test@example.invalid',active:true,isEmailVerified:true};
const order:AdminOrder={id:19,userId:7,customerName:'Test Customer',totalAmount:500,status:'Confirmed',paymentMethod:'COD',paymentStatus:'Pending',isBuyNow:false,createdAt:'2026-12-30T00:00:00Z'};
const product={name:'Watch',brand:'Brand',description:'Description',price:500,discountPrice:450,categoryId:2,isFeatured:false};
const adjustment={adjustmentId:'d870641b-84db-4830-a9c6-6acac8ea14c6',quantity:-2,reason:'Damaged packaging'};
const recorded={adjustmentId:adjustment.adjustmentId,productId:4,adminId:8,quantityChanged:-2,previousStock:10,newStock:8,reason:adjustment.reason,createdAt:'2026-12-30T00:00:00Z'};
describe('Day 14 admin HTTP contracts',()=>{
  let api:AdminApiService;let http:HttpTestingController;
  beforeEach(()=>{TestBed.configureTestingModule({providers:[provideExperimentalZonelessChangeDetection(),provideHttpClient(),provideHttpClientTesting()]});api=TestBed.inject(AdminApiService);http=TestBed.inject(HttpTestingController);});
  afterEach(()=>{http.verify();TestBed.resetTestingModule();});
  it('reads three distinct dashboards and supplies required stock threshold',()=>{
    api.userDashboard().subscribe(x=>expect(x.totalCustomers).toBe(8));http.expectOne(U+'/dashboard').flush(ok({totalCustomers:8,activeCustomers:7,blockedCustomers:1,verifiedCustomers:6}));
    api.productDashboard(5).subscribe();const stock=http.expectOne(r=>r.url===P+'/dashboard');expect(stock.request.params.get('lowStockThreshold')).toBe('5');stock.flush(ok({summary:{},lowStockItems:[]}));
    api.orderDashboard().subscribe(x=>expect(x.summary.netCollectedAmount).toBe(400));http.expectOne(O+'/dashboard').flush(ok({summary:{netCollectedAmount:400},ordersByStatus:[],recentOrders:[],topProducts:[]}));
  });
  it('preserves false active filter and server pagination',()=>{
    api.customers({search:'Test',active:false,page:2,pageSize:10}).subscribe(x=>expect(x.totalCount).toBe(21));
    const r=http.expectOne(r=>r.url===U+'/customers');expect(r.request.params.get('active')).toBe('false');expect(r.request.params.get('search')).toBe('Test');expect(r.request.params.get('page')).toBe('2');r.flush(ok(page([customer],21,2)));
  });
  it('finds a requested customer through authorized list pages, not an invented detail route',()=>{
    api.customer(7).subscribe(x=>expect(x?.id).toBe(7));
    http.expectOne(r=>r.url===U+'/customers'&&r.params.get('page')==='1').flush(ok(page([{...customer,id:6}],11,1)));
    http.expectOne(r=>r.url===U+'/customers'&&r.params.get('page')==='2').flush(ok(page([customer],11,2)));
  });
  it('blocks/unblocks via PATCH with no body',()=>{
    api.setCustomerActive(7,false).subscribe(x=>expect(x.active).toBeFalse());let r=http.expectOne(U+'/customers/7/block');expect(r.request.method).toBe('PATCH');expect(r.request.body).toBeNull();r.flush(ok({...customer,active:false}));
    api.setCustomerActive(7,true).subscribe();r=http.expectOne(U+'/customers/7/unblock');expect(r.request.body).toBeNull();r.flush(ok(customer));
  });
  it('creates and updates categories using only name',()=>{
    api.createCategory('Automatic').subscribe(id=>expect(id).toBe(3));let r=http.expectOne(P+'/categories');expect(r.request.method).toBe('POST');expect(r.request.body).toEqual({name:'Automatic'});r.flush(ok(3));
    api.updateCategory(3,'Automatic watches').subscribe();r=http.expectOne(P+'/categories/3');expect(r.request.method).toBe('PUT');expect(r.request.body).toEqual({name:'Automatic watches'});r.flush(ok(null));
    api.deleteCategory(3).subscribe();r=http.expectOne(P+'/categories/3');expect(r.request.method).toBe('DELETE');r.flush(ok(null));
  });
  it('reads original and discounted prices and creates product with initial stock',()=>{
    api.productDetails(4).subscribe(p=>expect(p.discountPrice).toBe(450));http.expectOne(PRODUCT_API_URL+'/product/4').flush(ok({...product,id:4,stock:10,category:'Automatic'}));
    api.createProduct({...product,stock:10}).subscribe(id=>expect(id).toBe(4));let r=http.expectOne(P+'/products');expect(r.request.method).toBe('POST');expect(r.request.body).toEqual({...product,stock:10});r.flush(ok(4));
  });
  it('updates product without stock and deletes only using the supplied endpoint',()=>{
    api.updateProduct(4,product).subscribe();let r=http.expectOne(P+'/products/4');expect(r.request.method).toBe('PUT');expect(r.request.body).toEqual(product);expect(r.request.body.stock).toBeUndefined();r.flush(ok(null));
    api.deleteProduct(4).subscribe();r=http.expectOne(P+'/products/4');expect(r.request.method).toBe('DELETE');r.flush(ok(null));
  });
  it('manages image metadata with real image IDs and no file/base64 content',()=>{
    api.images(4).subscribe();http.expectOne(P+'/products/4/images').flush(ok([]));
    api.addImage(4,'https://example.invalid/watch.jpg',true).subscribe(id=>expect(id).toBe(5));let r=http.expectOne(P+'/products/4/images');expect(r.request.body).toEqual({imageUrl:'https://example.invalid/watch.jpg',isPrimary:true});r.flush(ok(5));
    api.setPrimaryImage(4,5).subscribe();r=http.expectOne(P+'/products/4/images/5/primary');expect(r.request.method).toBe('PUT');expect(r.request.body).toBeNull();r.flush(ok(null));
    api.deleteImage(4,5).subscribe();r=http.expectOne(P+'/products/4/images/5');expect(r.request.method).toBe('DELETE');r.flush(ok(null));
  });
  it('manages specification records by real IDs',()=>{
    api.specifications(4).subscribe();http.expectOne(P+'/products/4/specifications').flush(ok([]));
    api.addSpecification(4,'Movement','Quartz').subscribe(id=>expect(id).toBe(6));let r=http.expectOne(P+'/products/4/specifications');expect(r.request.body).toEqual({name:'Movement',value:'Quartz'});r.flush(ok(6));
    api.updateSpecification(4,6,'Movement','Automatic').subscribe();r=http.expectOne(P+'/products/4/specifications/6');expect(r.request.method).toBe('PUT');expect(r.request.body).toEqual({name:'Movement',value:'Automatic'});r.flush(ok(null));
    api.deleteSpecification(4,6).subscribe();r=http.expectOne(P+'/products/4/specifications/6');expect(r.request.method).toBe('DELETE');r.flush(ok(null));
  });
  it('uses a signed stock delta, unique adjustment ID, reason and history endpoint',()=>{
    api.inventory({maxStock:0,page:2,pageSize:10}).subscribe();let r=http.expectOne(r=>r.url===P+'/inventory');expect(r.request.params.get('maxStock')).toBe('0');r.flush(ok(page([])));
    api.adjustStock(4,adjustment).subscribe(x=>expect(x.newStock).toBe(8));r=http.expectOne(P+'/inventory/4/adjust');expect(r.request.method).toBe('POST');expect(r.request.body).toEqual(adjustment);r.flush(ok(recorded));
    api.inventoryHistory(4).subscribe(x=>expect(x[0].adjustmentId).toBe(adjustment.adjustmentId));http.expectOne(P+'/inventory/4/history').flush(ok([recorded]));
  });
  it('reads reviews per product and changes visibility without deleting',()=>{
    api.reviews(4,2,10).subscribe();let r=http.expectOne(r=>r.url===P+'/reviews/product/4');expect(r.request.params.get('page')).toBe('2');r.flush(ok({...page([]),averageRating:0}));
    api.setReviewHidden(6,true).subscribe();r=http.expectOne(P+'/reviews/6/visibility');expect(r.request.method).toBe('PATCH');expect(r.request.body).toEqual({hidden:true});r.flush(ok(true));
    api.setReviewHidden(6,false).subscribe();r=http.expectOne(P+'/reviews/6/visibility');expect(r.request.body).toEqual({hidden:false});r.flush(ok(true));
  });
  it('sends exact order search, enum and payment filters',()=>{
    api.orders({search:'19',status:'Confirmed',paymentStatus:'Paid',paymentMethod:'Razorpay',page:1,pageSize:10}).subscribe();
    const r=http.expectOne(x=>x.url===O+'/orders');expect(r.request.params.get('status')).toBe('Confirmed');expect(r.request.params.get('paymentStatus')).toBe('Paid');expect(r.request.params.get('paymentMethod')).toBe('Razorpay');r.flush(ok(page([order])));
  });
  it('ships and delivers via dedicated PATCH routes, sending explicit cashCollected',()=>{
    api.orderDetails(19).subscribe(x=>expect(x.id).toBe(19));http.expectOne(O+'/orders/19').flush(ok(order));
    api.shipOrder(19).subscribe();let r=http.expectOne(O+'/orders/19/ship');expect(r.request.method).toBe('PATCH');expect(r.request.body).toBeNull();r.flush(ok({...order,status:'Shipped'}));
    api.deliverOrder(19,true).subscribe(x=>expect(x.paymentStatus).toBe('Paid'));r=http.expectOne(O+'/orders/19/deliver');expect(r.request.method).toBe('PATCH');expect(r.request.body).toEqual({cashCollected:true});r.flush(ok({...order,status:'Delivered',paymentStatus:'Paid'}));
  });
  it('shows returned cancellation status, not fabricated refund success',()=>{
    api.cancelOrder(19).subscribe(x=>expect(x.status).toBe('Cancelling'));let r=http.expectOne(O+'/orders/19/cancel');expect(r.request.method).toBe('PATCH');expect(r.request.body).toBeNull();r.flush(ok({orderId:19,status:'Cancelling',paymentStatus:'Paid',returnReason:null}));
    http.expectOne(O+'/orders/19').flush(ok({...order,status:'Cancelling',paymentStatus:'Paid'}));
  });
  it('approves, rejects and receives whole-order returns using exact routes and payload',()=>{
    api.approveReturn(19).subscribe();let r=http.expectOne(O+'/orders/19/return/approve');expect(r.request.method).toBe('PATCH');expect(r.request.body).toBeNull();r.flush(ok({orderId:19}));http.expectOne(O+'/orders/19').flush(ok({...order,status:'ReturnApproved'}));
    api.rejectReturn(19).subscribe();r=http.expectOne(O+'/orders/19/return/reject');expect(r.request.body).toBeNull();r.flush(ok({orderId:19}));http.expectOne(O+'/orders/19').flush(ok({...order,status:'Delivered'}));
    api.receiveReturn(19,true,true).subscribe(x=>expect(x.paymentStatus).toBe('Refunded'));r=http.expectOne(O+'/orders/19/return/receive');expect(r.request.body).toEqual({restockable:true,cashRefunded:true});r.flush(ok({orderId:19}));http.expectOne(O+'/orders/19').flush(ok({...order,status:'Returned',paymentStatus:'Refunded'}));
  });
  it('rejects unsuccessful API envelopes instead of claiming success',()=>{
    api.deleteProduct(4).subscribe({next:()=>fail('Expected rejection'),error:e=>expect(e.message).toBe('Not allowed')});
    http.expectOne(P+'/products/4').flush({success:false,message:'Not allowed',data:null,errors:null});
  });
});
describe('Day 14 safe lifecycle rules',()=>{
  it('offers cancellation only for eligible whole orders',()=>{
    expect(canAdminCancel(order)).toBeTrue();expect(canAdminCancel({...order,status:'Shipped'})).toBeFalse();
    expect(canAdminCancel({...order,paymentMethod:'Razorpay',status:'Pending'})).toBeFalse();
    expect(canAdminCancel({...order,paymentMethod:'Razorpay',paymentStatus:'Paid'})).toBeTrue();
  });
  it('does not offer shipping or delivery for unverified online payment',()=>{
    expect(canAdminShip({...order,paymentMethod:'Razorpay'})).toBeFalse();
    expect(canAdminShip({...order,paymentMethod:'Razorpay',paymentStatus:'Paid'})).toBeTrue();
    expect(canAdminDeliver({...order,paymentMethod:'Razorpay',status:'Shipped'})).toBeFalse();
  });
  it('requires actual COD collection and received/restockable goods plus manual COD refund confirmation',()=>{
    const api=jasmine.createSpyObj<AdminApiService>('api',['orderDetails','deliverOrder','receiveReturn']);
    api.orderDetails.and.returnValue(of({...order,status:'Shipped'}));api.deliverOrder.and.returnValue(of({...order,status:'Delivered',paymentStatus:'Paid'}));
    api.receiveReturn.and.returnValue(of({...order,status:'Returned',paymentStatus:'Refunded'}));
    TestBed.configureTestingModule({providers:[provideExperimentalZonelessChangeDetection(),{provide:AdminApiService,useValue:api},
      {provide:ActivatedRoute,useValue:{snapshot:{paramMap:convertToParamMap({id:19})}}},{provide:Router,useValue:{}},
      {provide:ToastService,useValue:{show:jasmine.createSpy('show')}}]});
    const c=TestBed.runInInjectionContext(()=>new AdminOrderDetailsComponent());
    c.ask('deliver');expect(c.target).toBeNull();
    c.cashCollected=true;c.ask('deliver');c.confirm();expect(api.deliverOrder).toHaveBeenCalledWith(19,true);
    c.order={...order,status:'ReturnApproved',paymentStatus:'Paid'};c.restockable=true;c.ask('receive');expect(c.target).toBeNull();
    c.cashRefunded=true;c.ask('receive');c.confirm();expect(api.receiveReturn).toHaveBeenCalledWith(19,true,true);
    TestBed.resetTestingModule();
  });
  it('keeps a saved stock-adjustment UUID and body across 503, then clears only on confirmed result',()=>{
    // Node test harness lacks sessionStorage; browser tests use real per-tab storage.
    const own=Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');
    if(typeof sessionStorage==='undefined'){
      const data=new Map<string,string>();Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>data.set(k,v),removeItem:(k:string)=>data.delete(k)}});
    }
    const key='silko.inventory-adjust.v1.777';const old=sessionStorage.getItem(key);
    try{
      sessionStorage.setItem(key,JSON.stringify({productId:4,request:adjustment}));
      const api=jasmine.createSpyObj<AdminApiService>('api',['inventory','adjustStock','inventoryHistory']);
      api.inventory.and.returnValue(of(page([])));api.adjustStock.and.returnValue(throwError(()=>new HttpErrorResponse({status:503})));api.inventoryHistory.and.returnValue(of([]));
      TestBed.configureTestingModule({providers:[provideExperimentalZonelessChangeDetection(),{provide:PLATFORM_ID,useValue:'browser'},
        {provide:AdminApiService,useValue:api},{provide:ActivatedRoute,useValue:{snapshot:{queryParamMap:convertToParamMap({})}}},
        {provide:AuthService,useValue:{getUserId:()=>777,getSessionVersion:()=>1}},
        {provide:ToastService,useValue:{show:jasmine.createSpy('show')}},{provide:Store,useValue:{dispatch:jasmine.createSpy('dispatch')}}]});
      const c=TestBed.runInInjectionContext(()=>new AdminInventoryComponent());
      c.adjust();expect(c.pending?.request).toEqual(adjustment);expect(api.adjustStock).toHaveBeenCalledWith(4,adjustment);
      api.adjustStock.and.returnValue(of(recorded));c.adjust();expect(api.adjustStock.calls.allArgs()).toEqual([[4,adjustment],[4,adjustment]]);expect(c.pending).toBeNull();expect(sessionStorage.getItem(key)).toBeNull();
    }finally{if(old===null)sessionStorage.removeItem(key);else sessionStorage.setItem(key,old);if(!own&&typeof window==='undefined')Reflect.deleteProperty(globalThis,'sessionStorage');TestBed.resetTestingModule();}
  });
});
