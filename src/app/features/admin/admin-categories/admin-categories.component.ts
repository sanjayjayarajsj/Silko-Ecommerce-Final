import { Component, DestroyRef, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable } from 'rxjs';
import { ProductService, CategoryDto } from '../../products/product.service';
import { AdminApiService } from '../admin-api.service';
import { ToastService } from '../../../core/services/toast.service';
import { apiErrorMessage } from '../../../core/models/api-response';
@Component({selector:'app-admin-categories',standalone:true,imports:[FormsModule,RouterLink],
  templateUrl:'./admin-categories.component.html',styleUrls:['../admin-products/admin-products.component.css']})
export class AdminCategoriesComponent {
  private api=inject(AdminApiService);private catalog=inject(ProductService);private toast=inject(ToastService);private destroy=inject(DestroyRef);
  categories:CategoryDto[]=[];name='';editId:number|null=null;loading=true;busy=false;error='';
  constructor(){this.load();}
  load(){this.loading=true;this.error='';this.catalog.getCategories().pipe(takeUntilDestroyed(this.destroy)).subscribe({
    next:items=>{this.categories=items;this.loading=false;},error:e=>{this.loading=false;this.error=apiErrorMessage(e);}
  });}
  edit(c:CategoryDto){this.editId=c.id;this.name=c.name;}
  reset(){this.editId=null;this.name='';}
  save(){
    let name=this.name.trim();if(!name||name.length>100||this.busy)return;
    if(this.categories.some(c=>c.id!==this.editId&&c.name.toLowerCase()===name.toLowerCase())){this.toast.show('Category already exists');return;}
    this.mutate(this.editId===null?this.api.createCategory(name):this.api.updateCategory(this.editId,name),()=>this.reset());
  }
  remove(c:CategoryDto){if(!this.busy&&window.confirm('Delete category '+c.name+'? The server will check whether it can be removed.'))this.mutate(this.api.deleteCategory(c.id),()=>{if(this.editId===c.id)this.reset();});}
  private mutate(request:Observable<unknown>,done:()=>void){
    if(this.busy)return;this.busy=true;
    request.pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next:()=>{this.busy=false;done();this.toast.show('Category changes saved');this.load();},
      error:e=>{this.busy=false;this.toast.show(apiErrorMessage(e));this.load();}
    });
  }
}
