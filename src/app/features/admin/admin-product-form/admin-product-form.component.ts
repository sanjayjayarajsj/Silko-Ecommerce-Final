import { Component, DestroyRef, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { forkJoin, Observable } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Store } from '@ngrx/store';
import { loadProducts } from '../../../store/products/products.actions';
import { ProductService, CategoryDto } from '../../products/product.service';
import { AdminApiService } from '../admin-api.service';
import { SaveProduct, AdminImage, AdminSpecification } from '../admin-api.model';
import { ToastService } from '../../../core/services/toast.service';
import { apiErrorMessage } from '../../../core/models/api-response';
import { handleImageError } from '../../../shared/image-fallback';

@Component({ selector:'app-admin-product-form', standalone:true, imports:[FormsModule,RouterLink],
  templateUrl:'./admin-product-form.component.html', styleUrl:'./admin-product-form.component.css',
  styles:['.product-form input[type=checkbox]{width:auto;} .product-form select{width:100%;padding:10px;border:1px solid var(--color-border);border-radius:var(--radius-sm);background:var(--color-white);font:inherit;} .product-form + .product-form{margin-top:20px;}'] })
export class AdminProductFormComponent {
  private route=inject(ActivatedRoute); private router=inject(Router); private api=inject(AdminApiService);
  private catalog=inject(ProductService); private toast=inject(ToastService); private store=inject(Store); private destroy=inject(DestroyRef);
  productId: number|null=null; isEditMode=false; loading=true; saving=false; submitted=false; error=''; assetError=''; assetBusy=false;
  uncertainCreate=false; uncertainAsset=false;
  name=''; brand=''; categoryId: number|null=null; price: number|null=null; discountPrice: number|null=null;
  stock: number|null=0; description=''; isFeatured=false;
  categories: CategoryDto[]=[]; brandOptions:string[]=[]; images: AdminImage[]=[]; specifications: AdminSpecification[]=[];
  imageUrl=''; isPrimary=false; specName=''; specValue=''; specId:number|null=null; handleImageError=handleImageError;
  constructor(){
    const id=this.route.snapshot.paramMap.get('id'); if(id){ this.productId=Number(id);this.isEditMode=true; }
    this.load();
  }
  load(){
    this.loading=true;this.error='';
    const base={categories:this.catalog.getCategories(),products:this.catalog.getProducts()};
    if(this.productId){
      forkJoin({...base,product:this.api.productDetails(this.productId)}).pipe(takeUntilDestroyed(this.destroy)).subscribe({
        next:({categories,products,product})=>{
          this.categories=categories;this.brandOptions=[...new Set(products.map(p=>p.brand))].sort();
          this.name=product.name;this.brand=product.brand;this.description=product.description;this.price=product.price;
          this.discountPrice=product.discountPrice??null;this.stock=product.stock;this.isFeatured=product.isFeatured;
          this.categoryId=categories.find(c=>c.name===product.category)?.id??null;
          this.loading=false;this.loadAssets();
        },error:e=>{this.error=apiErrorMessage(e);this.loading=false;}
      });
    }else{
      forkJoin(base).pipe(takeUntilDestroyed(this.destroy)).subscribe({next:({categories,products})=>{
        this.categories=categories;this.brandOptions=[...new Set(products.map(p=>p.brand))].sort();this.loading=false;
      },error:e=>{this.error=apiErrorMessage(e);this.loading=false;}});
    }
  }
  get isPriceInvalid(){return this.price===null || !Number.isFinite(this.price) || this.price<1 || this.price>99999999;}
  get isDiscountInvalid(){return this.discountPrice!==null && (!Number.isFinite(this.discountPrice)||this.discountPrice<1||this.discountPrice>=Number(this.price));}
  get isStockInvalid(){return this.stock===null || !Number.isInteger(this.stock)||this.stock<0||this.stock>100000;}
  save(){
    if(this.saving||this.uncertainCreate)return;
    this.submitted=true;
    if(!this.name.trim()||this.name.trim().length>200||!this.brand.trim()||this.brand.trim().length>100||
       !this.description.trim()||this.description.trim().length>5000||!this.categories.some(c=>c.id===this.categoryId)||
       this.isPriceInvalid||this.isDiscountInvalid||(!this.isEditMode&&this.isStockInvalid))return;
    const product:SaveProduct={name:this.name.trim(),brand:this.brand.trim(),description:this.description.trim(),
      price:this.price!,discountPrice:this.discountPrice,categoryId:this.categoryId!,isFeatured:this.isFeatured};
    this.saving=true;
    if(this.productId){
      this.api.updateProduct(this.productId,product).pipe(takeUntilDestroyed(this.destroy)).subscribe({
        next:()=>{this.saving=false;this.toast.show('Product details saved');this.store.dispatch(loadProducts());},
        error:e=>{this.saving=false;this.toast.show(apiErrorMessage(e));}
      });
    }else{
      this.api.createProduct({...product,stock:this.stock!}).pipe(takeUntilDestroyed(this.destroy)).subscribe({
        next:id=>{
          this.productId=id;this.isEditMode=true;this.saving=false;
          this.toast.show('Product created. Add images and specifications now.');this.store.dispatch(loadProducts());
          void this.router.navigate(['/admin/products/edit',id],{replaceUrl:true});this.loadAssets();
        },
        error:e=>{this.saving=false;this.toast.show(apiErrorMessage(e));
          if(!(e instanceof HttpErrorResponse)||![400,401,403,409,422].includes(e.status))this.uncertainCreate=true;
        }
      });
    }
  }
  loadAssets(){
    if(!this.productId)return;
    this.assetError='';this.assetBusy=true;
    forkJoin({images:this.api.images(this.productId),specifications:this.api.specifications(this.productId)})
      .pipe(takeUntilDestroyed(this.destroy)).subscribe({
        next:({images,specifications})=>{this.images=images;this.specifications=specifications;this.assetBusy=false;},
        error:e=>{this.assetError=apiErrorMessage(e);this.assetBusy=false;}
      });
  }
  private mutate(request: Observable<unknown>, created=false, done?:()=>void){
    if(this.assetBusy || this.uncertainAsset)return;
    this.assetBusy=true;this.assetError='';
    request.pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next:()=>{done?.();this.toast.show('Changes saved');this.store.dispatch(loadProducts());this.loadAssets();},
      error:e=>{
        this.toast.show(apiErrorMessage(e));
        if(created && (!(e instanceof HttpErrorResponse)||![400,401,403,409,422].includes(e.status)))this.uncertainAsset=true;
        this.loadAssets();
      }
    });
  }
  acknowledgeAssets(){this.uncertainAsset=false;}
  get validImageUrl(){
    try{const u=new URL(this.imageUrl.trim());return u.protocol==='https:'&&!u.username&&!u.password&&this.imageUrl.trim().length<=2048;}
    catch{return false;}
  }
  addImage(){
    if(!this.productId||!this.validImageUrl)return;
    if(this.images.some(i=>i.imageUrl===this.imageUrl.trim())){this.toast.show('Image already exists');return;}
    this.mutate(this.api.addImage(this.productId,this.imageUrl.trim(),this.isPrimary),true,()=>{this.imageUrl='';this.isPrimary=false;});
  }
  makePrimary(image:AdminImage){if(this.productId&&!image.isPrimary)this.mutate(this.api.setPrimaryImage(this.productId,image.id));}
  removeImage(image:AdminImage){if(this.productId&&window.confirm('Remove this image from the product?'))this.mutate(this.api.deleteImage(this.productId,image.id));}
  editSpecification(spec:AdminSpecification){this.specId=spec.id;this.specName=spec.name;this.specValue=spec.value;}
  cancelSpec(){this.specId=null;this.specName='';this.specValue='';}
  saveSpec(){
    if(!this.productId||!this.specName.trim()||!this.specValue.trim()||this.specName.trim().length>100||this.specValue.trim().length>500)return;
    const name=this.specName.trim(),value=this.specValue.trim();
    const request=this.specId===null?this.api.addSpecification(this.productId,name,value):this.api.updateSpecification(this.productId,this.specId,name,value);
    this.mutate(request,this.specId===null,()=>this.cancelSpec());
  }
  removeSpec(spec:AdminSpecification){if(this.productId&&window.confirm('Remove this specification?'))this.mutate(this.api.deleteSpecification(this.productId,spec.id),false,()=>{if(this.specId===spec.id)this.cancelSpec();});}
  cancel(){void this.router.navigate(['/admin/products']);}
}
